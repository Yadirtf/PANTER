import { DurableObject } from 'cloudflare:workers';
import {
  DriverMessageSchema,
  DRIVER_HEARTBEAT_MS,
  DRIVER_STALE_MS,
  MIN_POSITION_INTERVAL_MS,
  TrackingErrorCode,
  type TrackingServerMessage,
  type VehicleType,
} from '@panter/contracts';
import type { Env } from '../env';
import type { PresenceEntry } from '../modules/tracking/domain/presence';
import { ZONE_INDEX_SHARD } from './zone-index';

/** Cabeceras internas que pone el Worker tras verificar el JWT (no vienen del cliente). */
export const DRIVER_ID_HEADER = 'X-Driver-Id';
export const VEHICLE_TYPE_HEADER = 'X-Vehicle-Type';
export const ACCEPT_PROTOCOL_HEADER = 'X-Accept-Protocol';

interface TrackerState {
  driverId: string;
  vehicleType?: VehicleType;
  available: boolean;
  lastSeenAt: number;
  lat?: number;
  lng?: number;
}

const now = () => Date.now();

/**
 * Uno por conductor conectado (HU-501). Mantiene el WebSocket (con Hibernation API), recibe las
 * posiciones GPS, guarda la última y la publica en `ZoneIndex`. Si el conductor deja de enviar
 * mensajes por `DRIVER_STALE_MS`, una alarma lo marca desconectado y lo retira del índice.
 */
export class DriverTracker extends DurableObject<Env> {
  private zone() {
    return this.env.ZONE_INDEX.get(this.env.ZONE_INDEX.idFromName(ZONE_INDEX_SHARD));
  }

  private async load(): Promise<TrackerState | null> {
    return (await this.ctx.storage.get<TrackerState>('state')) ?? null;
  }

  private async save(state: TrackerState): Promise<void> {
    await this.ctx.storage.put('state', state);
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Se esperaba Upgrade: websocket', { status: 426 });
    }
    const driverId = request.headers.get(DRIVER_ID_HEADER);
    if (!driverId) return new Response('Falta la identidad del conductor', { status: 401 });
    const vehicleType =
      (request.headers.get(VEHICLE_TYPE_HEADER) as VehicleType | null) ?? undefined;

    const pair = new WebSocketPair();
    const server = pair[1];
    // acceptWebSocket (no server.accept()) permite hibernar con la conexión abierta.
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ driverId, vehicleType });

    const state: TrackerState = {
      driverId,
      ...(vehicleType ? { vehicleType } : {}),
      available: false,
      lastSeenAt: 0, // aún no hay posición: la primera nunca choca con el anti-flood
    };
    await this.save(state);

    this.send(server, {
      type: 'ready',
      driverId,
      staleAfterMs: DRIVER_STALE_MS,
      heartbeatMs: DRIVER_HEARTBEAT_MS,
    });

    const headers: HeadersInit = {};
    const accept = request.headers.get(ACCEPT_PROTOCOL_HEADER);
    if (accept) headers['Sec-WebSocket-Protocol'] = accept;
    return new Response(null, { status: 101, webSocket: pair[0], headers });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const state = (await this.load()) ?? this.fromAttachment(ws);
    if (!state) {
      ws.close(1011, 'sin estado');
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    } catch {
      this.send(ws, errorMsg(TrackingErrorCode.INVALID_MESSAGE, 'JSON inválido'));
      return;
    }
    const message = DriverMessageSchema.safeParse(parsed);
    if (!message.success) {
      this.send(ws, errorMsg(TrackingErrorCode.INVALID_MESSAGE, 'Mensaje no reconocido'));
      return;
    }

    const at = now();
    if (message.data.type === 'available') {
      await this.setAvailability(state, message.data.available, message.data.vehicleType);
      return;
    }

    // type === 'position'
    if (at - state.lastSeenAt < MIN_POSITION_INTERVAL_MS) {
      this.send(ws, errorMsg(TrackingErrorCode.TOO_FREQUENT, 'Posiciones demasiado seguidas'));
      return;
    }
    const { lat, lng } = message.data;
    const next: TrackerState = { ...state, available: true, lastSeenAt: at, lat, lng };
    await this.save(next);
    await this.publish(next);
    await this.ctx.storage.setAlarm(at + DRIVER_STALE_MS);
    this.send(ws, { type: 'ack', at });
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const state = (await this.load()) ?? this.fromAttachment(ws);
    if (state) await this.zone().remove(state.driverId);
    ws.close(code, reason);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    const state = (await this.load()) ?? this.fromAttachment(ws);
    if (state) await this.zone().remove(state.driverId);
  }

  override async alarm(): Promise<void> {
    const state = await this.load();
    if (!state) return;
    if (now() - state.lastSeenAt >= DRIVER_STALE_MS) {
      await this.zone().remove(state.driverId);
      await this.save({ ...state, available: false });
      for (const socket of this.ctx.getWebSockets()) socket.close(1000, 'inactivo');
    } else {
      // Llegó una posición después de programar la alarma: reprograma al nuevo vencimiento.
      await this.ctx.storage.setAlarm(state.lastSeenAt + DRIVER_STALE_MS);
    }
  }

  private async setAvailability(
    state: TrackerState,
    available: boolean,
    vehicleType?: VehicleType,
  ): Promise<void> {
    const next: TrackerState = {
      ...state,
      available,
      ...(vehicleType ? { vehicleType } : {}),
    };
    await this.save(next);
    if (!available) {
      await this.zone().remove(state.driverId);
    } else if (next.lat !== undefined && next.lng !== undefined) {
      await this.publish(next);
    }
  }

  private async publish(state: TrackerState): Promise<void> {
    if (state.lat === undefined || state.lng === undefined) return;
    const entry: PresenceEntry = {
      driverId: state.driverId,
      lat: state.lat,
      lng: state.lng,
      ...(state.vehicleType ? { vehicleType: state.vehicleType } : {}),
      lastSeenAt: state.lastSeenAt,
    };
    await this.zone().upsert(entry);
  }

  private fromAttachment(ws: WebSocket): TrackerState | null {
    const data = ws.deserializeAttachment() as {
      driverId?: string;
      vehicleType?: VehicleType;
    } | null;
    if (!data?.driverId) return null;
    return {
      driverId: data.driverId,
      ...(data.vehicleType ? { vehicleType: data.vehicleType } : {}),
      available: false,
      lastSeenAt: 0,
    };
  }

  private send(ws: WebSocket, message: TrackingServerMessage): void {
    ws.send(JSON.stringify(message));
  }
}

function errorMsg(code: TrackingErrorCode, message: string): TrackingServerMessage {
  return { type: 'error', code, message };
}
