import { describe, expect, it } from 'vitest';
import { isStale, selectNearby, type PresenceEntry } from '../src/modules/tracking/domain/presence';

const STALE_MS = 60_000;
const CENTER = { lat: 1.0295, lng: -76.6165 }; // Parque principal de Villagarzón

function entry(partial: Partial<PresenceEntry> & { driverId: string }): PresenceEntry {
  return { lat: CENTER.lat, lng: CENTER.lng, lastSeenAt: 1_000_000, ...partial };
}

describe('isStale', () => {
  it('es obsoleto al cumplir el umbral', () => {
    const e = entry({ driverId: 'a', lastSeenAt: 0 });
    expect(isStale(e, STALE_MS - 1, STALE_MS)).toBe(false);
    expect(isStale(e, STALE_MS, STALE_MS)).toBe(true);
  });
});

describe('selectNearby', () => {
  const now = 1_000_000;

  it('ordena por distancia y recorta al límite', () => {
    const near = entry({ driverId: 'near', lat: 1.0296, lng: -76.6166, lastSeenAt: now });
    const mid = entry({ driverId: 'mid', lat: 1.035, lng: -76.62, lastSeenAt: now });
    const result = selectNearby(
      [mid, near],
      { center: CENTER, radiusMeters: 5_000, limit: 10 },
      now,
      STALE_MS,
    );
    expect(result.map((d) => d.driverId)).toEqual(['near', 'mid']);
    expect(result[0]!.distanceMeters).toBeLessThan(result[1]!.distanceMeters);
  });

  it('descarta conductores fuera del radio', () => {
    const far = entry({ driverId: 'far', lat: 1.2, lng: -76.6, lastSeenAt: now });
    const result = selectNearby(
      [far],
      { center: CENTER, radiusMeters: 2_000, limit: 10 },
      now,
      STALE_MS,
    );
    expect(result).toHaveLength(0);
  });

  it('descarta conductores obsoletos', () => {
    const stale = entry({ driverId: 'stale', lastSeenAt: now - STALE_MS });
    const fresh = entry({ driverId: 'fresh', lastSeenAt: now });
    const result = selectNearby(
      [stale, fresh],
      { center: CENTER, radiusMeters: 2_000, limit: 10 },
      now,
      STALE_MS,
    );
    expect(result.map((d) => d.driverId)).toEqual(['fresh']);
  });

  it('filtra por tipo de vehículo', () => {
    const moto = entry({ driverId: 'moto', vehicleType: 'MOTOTAXI', lastSeenAt: now });
    const taxi = entry({ driverId: 'taxi', vehicleType: 'TAXI', lastSeenAt: now });
    const result = selectNearby(
      [moto, taxi],
      { center: CENTER, radiusMeters: 2_000, vehicleType: 'TAXI', limit: 10 },
      now,
      STALE_MS,
    );
    expect(result.map((d) => d.driverId)).toEqual(['taxi']);
  });

  it('aplica el límite tras ordenar', () => {
    const entries = Array.from({ length: 5 }, (_, i) =>
      entry({ driverId: `d${i}`, lat: CENTER.lat + i * 0.0005, lng: CENTER.lng, lastSeenAt: now }),
    );
    const result = selectNearby(
      entries,
      { center: CENTER, radiusMeters: 5_000, limit: 2 },
      now,
      STALE_MS,
    );
    expect(result).toHaveLength(2);
    expect(result.map((d) => d.driverId)).toEqual(['d0', 'd1']);
  });
});
