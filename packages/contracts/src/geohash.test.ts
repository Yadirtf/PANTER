import { describe, expect, it } from 'vitest';
import { haversineMeters, type LatLng } from './geo';
import { encodeGeohash, geohashBounds, geohashesInRadius, GEOHASH_MAX_PRECISION } from './geohash';

// Punto de referencia clásico del algoritmo geohash (Jutlandia, Dinamarca).
const REFERENCE: LatLng = { lat: 57.64911, lng: 10.40744 };

describe('encodeGeohash', () => {
  it('coincide con los valores de referencia conocidos', () => {
    expect(encodeGeohash(REFERENCE, 5)).toBe('u4pru');
    expect(encodeGeohash(REFERENCE, 6)).toBe('u4pruy');
    expect(encodeGeohash(REFERENCE, 11)).toBe('u4pruydqqvj');
  });

  it('produce una cadena de la longitud pedida', () => {
    for (let p = 1; p <= GEOHASH_MAX_PRECISION; p++) {
      expect(encodeGeohash(REFERENCE, p)).toHaveLength(p);
    }
  });

  it('rechaza precisiones fuera de rango', () => {
    expect(() => encodeGeohash(REFERENCE, 0)).toThrow(RangeError);
    expect(() => encodeGeohash(REFERENCE, 13)).toThrow(RangeError);
    expect(() => encodeGeohash(REFERENCE, 1.5)).toThrow(RangeError);
  });

  it('comparte prefijo entre puntos cercanos', () => {
    const a = encodeGeohash({ lat: 1.0295, lng: -76.6165 }, 7);
    const b = encodeGeohash({ lat: 1.0296, lng: -76.6166 }, 7);
    expect(a.slice(0, 5)).toBe(b.slice(0, 5));
  });
});

describe('geohashBounds', () => {
  it('encierra el punto codificado', () => {
    const point: LatLng = { lat: 1.0295, lng: -76.6165 };
    const bounds = geohashBounds(encodeGeohash(point, 6));
    expect(point.lat).toBeGreaterThanOrEqual(bounds.south);
    expect(point.lat).toBeLessThanOrEqual(bounds.north);
    expect(point.lng).toBeGreaterThanOrEqual(bounds.west);
    expect(point.lng).toBeLessThanOrEqual(bounds.east);
  });

  it('rechaza caracteres inválidos', () => {
    expect(() => geohashBounds('u4pruia')).toThrow(RangeError); // 'i' no está en base32
  });
});

describe('geohashesInRadius', () => {
  const center: LatLng = { lat: 1.0295, lng: -76.6165 }; // Villagarzón
  const precision = 6;

  it('incluye la celda del centro', () => {
    const cells = geohashesInRadius(center, 2_000, precision);
    expect(cells).toContain(encodeGeohash(center, precision));
  });

  it('cubre todas las celdas de puntos dentro del radio (sin huecos)', () => {
    const radius = 2_000;
    const cells = new Set(geohashesInRadius(center, radius, precision));
    // Puntos repartidos en 16 rumbos a distintas distancias dentro del radio.
    for (let bearing = 0; bearing < 360; bearing += 22.5) {
      for (const frac of [0.25, 0.6, 0.95]) {
        const p = destination(center, radius * frac, bearing);
        expect(haversineMeters(center, p)).toBeLessThanOrEqual(radius);
        expect(cells.has(encodeGeohash(p, precision))).toBe(true);
      }
    }
  });

  it('no incluye celdas claramente fuera del radio', () => {
    const cells = new Set(geohashesInRadius(center, 2_000, precision));
    const far = destination(center, 50_000, 90); // 50 km al este
    expect(cells.has(encodeGeohash(far, precision))).toBe(false);
  });

  it('rechaza radios negativos', () => {
    expect(() => geohashesInRadius(center, -1, precision)).toThrow(RangeError);
  });
});

/** Punto a `distanceMeters` y `bearingDeg` del origen (fórmula directa esférica). */
function destination(origin: LatLng, distanceMeters: number, bearingDeg: number): LatLng {
  const R = 6_371_008.8;
  const d = distanceMeters / R;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (origin.lat * Math.PI) / 180;
  const lng1 = (origin.lng * Math.PI) / 180;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng),
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
    );
  return { lat: (lat2 * 180) / Math.PI, lng: (lng2 * 180) / Math.PI };
}
