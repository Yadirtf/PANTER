// HU-501: GET /drivers/nearby dentro de workerd. El proveedor de cercanía (realtime) se simula;
// aquí se prueban la autorización (solo DISPATCHER/ADMIN), el parseo de la query y el 503.
import { Role, TrackingRoutes } from '@panter/contracts';
import type { NearbyDriversQuery, NearbyDriversResponse } from '@panter/contracts';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildAuthFactories } from '../src/composition/auth';
import { buildTrackingFactories } from '../src/composition/tracking';
import type { Env } from '../src/env';
import { createApp } from '../src/index';
import { TrackingUnavailableError } from '../src/modules/tracking/application/ports';
import { createJoseAccessTokenSigner } from '../src/modules/auth/infrastructure/jose-access-tokens';
import { MemoryUserRepository } from './support/auth-fakes';
import { testKeys, type TestKeys } from './support/jwt-keys';

let keys: TestKeys;
beforeAll(async () => {
  keys = await testKeys();
});

const DRIVER_ID = '11111111-1111-4111-8111-111111111111';

function fakeProvider(onCall: (q: NearbyDriversQuery) => NearbyDriversResponse) {
  const calls: NearbyDriversQuery[] = [];
  return {
    calls,
    provider: () => ({
      async nearby(q: NearbyDriversQuery) {
        calls.push(q);
        return onCall(q);
      },
    }),
  };
}

function okResponse(q: NearbyDriversQuery): NearbyDriversResponse {
  return {
    drivers: [
      {
        driverId: DRIVER_ID,
        lat: q.center.lat,
        lng: q.center.lng,
        vehicleType: 'MOTOTAXI',
        distanceMeters: 42,
        lastSeenAt: 1_700_000_000_000,
      },
    ],
    center: q.center,
    radiusMeters: q.radiusMeters,
    generatedAt: 1_700_000_000_500,
  };
}

function setup(
  provider: () => { nearby: (q: NearbyDriversQuery) => Promise<NearbyDriversResponse> },
) {
  const app = createApp({
    auth: buildAuthFactories({ users: () => new MemoryUserRepository() }),
    tracking: buildTrackingFactories({ provider }),
  });
  const testEnv: Env = { ...env, JWT_PUBLIC_KEY: keys.publicKeyPem };
  async function get(query: string, roles: Role[] | null = [Role.DISPATCHER]) {
    const headers: Record<string, string> = {};
    if (roles) {
      const signer = createJoseAccessTokenSigner({ privateKeyPem: keys.privateKeyPem, kid: 'k' });
      const { token } = await signer.sign({
        userId: crypto.randomUUID(),
        roles,
        activeMode: 'passenger',
      });
      headers.authorization = `Bearer ${token}`;
    }
    return app.request(`${TrackingRoutes.NEARBY}?${query}`, { headers }, testEnv);
  }
  return { get };
}

describe('GET /drivers/nearby', () => {
  it('rechaza sin token (401)', async () => {
    const { get } = setup(fakeProvider(okResponse).provider);
    const res = await get('at=1.0295,-76.6165', null);
    expect(res.status).toBe(401);
  });

  it('rechaza a un pasajero (403)', async () => {
    const { get } = setup(fakeProvider(okResponse).provider);
    const res = await get('at=1.0295,-76.6165', [Role.PASSENGER]);
    expect(res.status).toBe(403);
  });

  it('permite a DISPATCHER y devuelve los conductores', async () => {
    const fake = fakeProvider(okResponse);
    const { get } = setup(fake.provider);
    const res = await get('at=1.0295,-76.6165');
    expect(res.status).toBe(200);
    const body = (await res.json()) as NearbyDriversResponse;
    expect(body.drivers.map((d) => d.driverId)).toEqual([DRIVER_ID]);
    // Radio por defecto de 2 km aplicado por el esquema.
    expect(fake.calls[0]!.radiusMeters).toBe(2000);
    expect(fake.calls[0]!.center).toEqual({ lat: 1.0295, lng: -76.6165 });
  });

  it('permite a ADMIN', async () => {
    const { get } = setup(fakeProvider(okResponse).provider);
    const res = await get('at=1.0295,-76.6165', [Role.ADMIN]);
    expect(res.status).toBe(200);
  });

  it('pasa radio, tipo de vehículo y límite', async () => {
    const fake = fakeProvider(okResponse);
    const { get } = setup(fake.provider);
    const res = await get('at=1.0295,-76.6165&radius=500&vehicleType=TAXI&limit=5');
    expect(res.status).toBe(200);
    expect(fake.calls[0]).toMatchObject({ radiusMeters: 500, vehicleType: 'TAXI', limit: 5 });
  });

  it('rechaza un centro mal formado (400)', async () => {
    const { get } = setup(fakeProvider(okResponse).provider);
    const res = await get('at=abc');
    expect(res.status).toBe(400);
  });

  it('rechaza un radio por encima del máximo (400)', async () => {
    const { get } = setup(fakeProvider(okResponse).provider);
    const res = await get('at=1.0295,-76.6165&radius=999999');
    expect(res.status).toBe(400);
  });

  it('responde 503 cuando realtime no está disponible', async () => {
    const { get } = setup(() => ({
      async nearby(): Promise<NearbyDriversResponse> {
        throw new TrackingUnavailableError();
      },
    }));
    const res = await get('at=1.0295,-76.6165');
    expect(res.status).toBe(503);
    expect((await res.json()) as { error: { code: string } }).toMatchObject({
      error: { code: 'TRACKING_UNAVAILABLE' },
    });
  });
});
