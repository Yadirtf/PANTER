import { describe, expect, it } from 'vitest';
import {
  DriverMessageSchema,
  NearbyDriversResponseSchema,
  NearbyDriversQuerySchema,
  NEARBY_DEFAULT_RADIUS_METERS,
  NEARBY_MAX_RADIUS_METERS,
  NEARBY_MAX_RESULTS,
} from './tracking';

describe('DriverMessageSchema', () => {
  it('acepta una posición válida', () => {
    const parsed = DriverMessageSchema.parse({
      type: 'position',
      lat: 1.0295,
      lng: -76.6165,
      headingDeg: 180,
      speedKph: 30,
      accuracyMeters: 8,
      at: 1_700_000_000_000,
    });
    expect(parsed.type).toBe('position');
  });

  it('acepta el interruptor de disponibilidad', () => {
    const parsed = DriverMessageSchema.parse({
      type: 'available',
      available: false,
      vehicleType: 'MOTOTAXI',
    });
    expect(parsed).toEqual({ type: 'available', available: false, vehicleType: 'MOTOTAXI' });
  });

  it('rechaza coordenadas fuera de rango', () => {
    expect(
      DriverMessageSchema.safeParse({ type: 'position', lat: 200, lng: 0, at: 1 }).success,
    ).toBe(false);
  });

  it('rechaza tipos desconocidos', () => {
    expect(DriverMessageSchema.safeParse({ type: 'ping' }).success).toBe(false);
  });
});

describe('NearbyDriversQuerySchema', () => {
  it('aplica radio y límite por defecto', () => {
    const q = NearbyDriversQuerySchema.parse({ center: { lat: 1, lng: -76 } });
    expect(q.radiusMeters).toBe(NEARBY_DEFAULT_RADIUS_METERS);
    expect(q.limit).toBe(NEARBY_MAX_RESULTS);
  });

  it('rechaza radios por encima del máximo', () => {
    expect(
      NearbyDriversQuerySchema.safeParse({
        center: { lat: 1, lng: -76 },
        radiusMeters: NEARBY_MAX_RADIUS_METERS + 1,
      }).success,
    ).toBe(false);
  });
});

describe('NearbyDriversResponseSchema', () => {
  it('valida una respuesta completa', () => {
    const res = NearbyDriversResponseSchema.parse({
      drivers: [
        {
          driverId: '11111111-1111-4111-8111-111111111111',
          lat: 1.03,
          lng: -76.61,
          vehicleType: 'TAXI',
          distanceMeters: 120,
          lastSeenAt: 1_700_000_000_000,
        },
      ],
      center: { lat: 1.0295, lng: -76.6165 },
      radiusMeters: 2000,
      generatedAt: 1_700_000_000_500,
    });
    expect(res.drivers).toHaveLength(1);
  });
});
