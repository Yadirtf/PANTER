import type { LatLng } from './geo';
import { EARTH_RADIUS_METERS } from './geo';

/**
 * Geohash puro (HU-501): indexa conductores por celda para consultar los cercanos sin recorrer
 * todo el índice. Lo usa `ZoneIndex` (api/realtime). Sin dependencias para poder compartirlo
 * entre la API, la app y la web.
 *
 * El geohash divide el mundo en una rejilla jerárquica: a más longitud de la cadena, más fina
 * la celda. Referencia de tamaños aproximados (ancho × alto en el ecuador):
 *   precisión 5 ≈ 4,9 km × 4,9 km · precisión 6 ≈ 1,2 km × 0,6 km · precisión 7 ≈ 153 m × 153 m
 */

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

export const GEOHASH_MIN_PRECISION = 1;
export const GEOHASH_MAX_PRECISION = 12;

function assertPrecision(precision: number): void {
  if (
    !Number.isInteger(precision) ||
    precision < GEOHASH_MIN_PRECISION ||
    precision > GEOHASH_MAX_PRECISION
  ) {
    throw new RangeError(
      `La precisión del geohash debe ser un entero entre ${GEOHASH_MIN_PRECISION} y ${GEOHASH_MAX_PRECISION}`,
    );
  }
}

/** Codifica un punto como geohash de la precisión dada (algoritmo estándar base32). */
export function encodeGeohash({ lat, lng }: LatLng, precision: number): string {
  assertPrecision(precision);
  let latLo = -90;
  let latHi = 90;
  let lngLo = -180;
  let lngHi = 180;
  let hash = '';
  let bit = 0;
  let ch = 0;
  let even = true; // se empieza por la longitud
  while (hash.length < precision) {
    if (even) {
      const mid = (lngLo + lngHi) / 2;
      if (lng >= mid) {
        ch = (ch << 1) | 1;
        lngLo = mid;
      } else {
        ch <<= 1;
        lngHi = mid;
      }
    } else {
      const mid = (latLo + latHi) / 2;
      if (lat >= mid) {
        ch = (ch << 1) | 1;
        latLo = mid;
      } else {
        ch <<= 1;
        latHi = mid;
      }
    }
    even = !even;
    if (++bit === 5) {
      hash += BASE32[ch];
      bit = 0;
      ch = 0;
    }
  }
  return hash;
}

export interface GeohashBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** Límites (bounding box) de la celda que representa un geohash. */
export function geohashBounds(hash: string): GeohashBounds {
  let latLo = -90;
  let latHi = 90;
  let lngLo = -180;
  let lngHi = 180;
  let even = true;
  for (const symbol of hash) {
    const idx = BASE32.indexOf(symbol.toLowerCase());
    if (idx === -1) throw new RangeError(`Carácter de geohash inválido: ${symbol}`);
    for (let mask = 16; mask >= 1; mask >>= 1) {
      if (even) {
        const mid = (lngLo + lngHi) / 2;
        if (idx & mask) lngLo = mid;
        else lngHi = mid;
      } else {
        const mid = (latLo + latHi) / 2;
        if (idx & mask) latLo = mid;
        else latHi = mid;
      }
      even = !even;
    }
  }
  return { south: latLo, west: lngLo, north: latHi, east: lngHi };
}

const toRad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Conjunto de celdas geohash (de la precisión dada) que cubren el círculo de radio `radiusMeters`
 * alrededor de `center`, sin huecos. Se muestrea la caja envolvente del círculo a un paso igual
 * a la mitad del lado de la celda: así cada celda tocada queda incluida. A escala del piloto
 * (radios ≤ pocos km, precisión 6) el conjunto es de unas pocas decenas de celdas.
 */
export function geohashesInRadius(
  center: LatLng,
  radiusMeters: number,
  precision: number,
): string[] {
  assertPrecision(precision);
  if (radiusMeters < 0) throw new RangeError('El radio no puede ser negativo');

  const metersPerDegLat = (Math.PI * EARTH_RADIUS_METERS) / 180;
  const cosLat = Math.max(Math.cos(toRad(center.lat)), 1e-6);
  const metersPerDegLng = metersPerDegLat * cosLat;

  const latRadius = radiusMeters / metersPerDegLat;
  const lngRadius = radiusMeters / metersPerDegLng;

  // Lado de la celda en grados para elegir el paso de muestreo (≤ medio lado ⇒ sin huecos).
  const sample = geohashBounds(encodeGeohash(center, precision));
  const cellLat = sample.north - sample.south;
  const cellLng = sample.east - sample.west;
  const stepLat = Math.max(cellLat / 2, 1e-9);
  const stepLng = Math.max(cellLng / 2, 1e-9);

  const cells = new Set<string>();
  for (let dLat = -latRadius; dLat <= latRadius + stepLat; dLat += stepLat) {
    const lat = Math.min(90, Math.max(-90, center.lat + dLat));
    for (let dLng = -lngRadius; dLng <= lngRadius + stepLng; dLng += stepLng) {
      let lng = center.lng + dLng;
      if (lng > 180) lng -= 360;
      else if (lng < -180) lng += 360;
      cells.add(encodeGeohash({ lat, lng }, precision));
    }
  }
  cells.add(encodeGeohash(center, precision));
  return [...cells];
}
