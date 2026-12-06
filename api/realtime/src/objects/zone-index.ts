import { DurableObject } from 'cloudflare:workers';
import {
  DRIVER_STALE_MS,
  geohashesInRadius,
  TRACKING_GEOHASH_PRECISION,
  type NearbyDriversResponse,
  type VehicleType,
} from '@panter/contracts';
import type { Env } from '../env';
import { cellOf, selectNearby, type PresenceEntry } from '../modules/tracking/domain/presence';

/** Nombre del único índice del piloto. Diseñado para poder repartirse por región más adelante. */
export const ZONE_INDEX_SHARD = 'global';

const STORAGE_PREFIX = 'd:';
const now = () => Date.now();

export interface NearbyInput {
  center: { lat: number; lng: number };
  radiusMeters: number;
  vehicleType?: VehicleType;
  limit: number;
}

/**
 * Índice de conductores disponibles por celda geohash (HU-501). Un solo objeto mantiene la última
 * posición de cada conductor y un índice celda → conductores en memoria, persistido en el
 * almacenamiento del DO para sobrevivir reinicios. Responde "conductores en un radio" leyendo solo
 * las celdas que lo cubren, no todo el índice: así escala al crecer la flota.
 *
 * Métodos invocados por RPC desde `DriverTracker` (upsert/remove) y desde el Worker (nearby).
 */
export class ZoneIndex extends DurableObject<Env> {
  private readonly entries = new Map<string, PresenceEntry>();
  private readonly byCell = new Map<string, Set<string>>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Hidrata el índice en memoria antes de atender cualquier llamada.
    ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.list<PresenceEntry>({ prefix: STORAGE_PREFIX });
      for (const entry of stored.values()) this.index(entry);
    });
  }

  private index(entry: PresenceEntry): void {
    this.entries.set(entry.driverId, entry);
    const cell = cellOf(entry.lat, entry.lng);
    let set = this.byCell.get(cell);
    if (!set) this.byCell.set(cell, (set = new Set()));
    set.add(entry.driverId);
  }

  private unindex(driverId: string): void {
    const prev = this.entries.get(driverId);
    if (!prev) return;
    this.entries.delete(driverId);
    const cell = cellOf(prev.lat, prev.lng);
    const set = this.byCell.get(cell);
    if (set) {
      set.delete(driverId);
      if (set.size === 0) this.byCell.delete(cell);
    }
  }

  /** Inserta o actualiza la posición de un conductor disponible. */
  async upsert(entry: PresenceEntry): Promise<void> {
    this.unindex(entry.driverId);
    this.index(entry);
    await this.ctx.storage.put(STORAGE_PREFIX + entry.driverId, entry);
  }

  /** Retira a un conductor del índice (se desconectó, se marcó no disponible o caducó). */
  async remove(driverId: string): Promise<void> {
    if (!this.entries.has(driverId)) return;
    this.unindex(driverId);
    await this.ctx.storage.delete(STORAGE_PREFIX + driverId);
  }

  /** Conductores disponibles dentro del radio, de más cerca a más lejos. */
  async nearby(input: NearbyInput): Promise<NearbyDriversResponse> {
    const at = now();
    const cells = geohashesInRadius(input.center, input.radiusMeters, TRACKING_GEOHASH_PRECISION);
    const candidates = new Map<string, PresenceEntry>();
    for (const cell of cells) {
      const ids = this.byCell.get(cell);
      if (!ids) continue;
      for (const id of ids) {
        const entry = this.entries.get(id);
        if (entry) candidates.set(id, entry);
      }
    }
    const drivers = selectNearby(
      candidates.values(),
      {
        center: input.center,
        radiusMeters: input.radiusMeters,
        ...(input.vehicleType ? { vehicleType: input.vehicleType } : {}),
        limit: input.limit,
      },
      at,
      DRIVER_STALE_MS,
    );
    return { drivers, center: input.center, radiusMeters: input.radiusMeters, generatedAt: at };
  }
}
