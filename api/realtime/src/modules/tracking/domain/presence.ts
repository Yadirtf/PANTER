import {
  encodeGeohash,
  haversineMeters,
  TRACKING_GEOHASH_PRECISION,
  type NearbyDriver,
  type VehicleType,
} from '@panter/contracts';

/**
 * Presencia de un conductor en el índice (HU-501). Lógica pura: sin Durable Objects ni red, para
 * poder probar la caducidad y la consulta por radio de forma aislada. `ZoneIndex` la usa sobre su
 * almacenamiento.
 */
export interface PresenceEntry {
  driverId: string;
  lat: number;
  lng: number;
  vehicleType?: VehicleType;
  /** Última posición recibida (epoch ms, reloj del servidor). */
  lastSeenAt: number;
}

/** Celda geohash (precisión del índice) de una posición. */
export function cellOf(lat: number, lng: number): string {
  return encodeGeohash({ lat, lng }, TRACKING_GEOHASH_PRECISION);
}

/** Un conductor está obsoleto si no envía posición desde hace al menos `staleMs`. */
export function isStale(entry: PresenceEntry, now: number, staleMs: number): boolean {
  return now - entry.lastSeenAt >= staleMs;
}

export interface NearbyFilter {
  center: { lat: number; lng: number };
  radiusMeters: number;
  vehicleType?: VehicleType;
  limit: number;
}

/**
 * Conductores dentro del radio: descarta obsoletos y los que no son del tipo pedido, calcula la
 * distancia, ordena de más cerca a más lejos y recorta a `limit`. Recibe solo las entradas
 * candidatas (las de las celdas que cubren el radio); la distancia exacta la decide el haversine.
 */
export function selectNearby(
  candidates: Iterable<PresenceEntry>,
  filter: NearbyFilter,
  now: number,
  staleMs: number,
): NearbyDriver[] {
  const result: NearbyDriver[] = [];
  for (const entry of candidates) {
    if (isStale(entry, now, staleMs)) continue;
    if (filter.vehicleType && entry.vehicleType !== filter.vehicleType) continue;
    const distanceMeters = haversineMeters(filter.center, { lat: entry.lat, lng: entry.lng });
    if (distanceMeters > filter.radiusMeters) continue;
    result.push({
      driverId: entry.driverId,
      lat: entry.lat,
      lng: entry.lng,
      ...(entry.vehicleType ? { vehicleType: entry.vehicleType } : {}),
      distanceMeters,
      lastSeenAt: entry.lastSeenAt,
    });
  }
  result.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return result.slice(0, filter.limit);
}
