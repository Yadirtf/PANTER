import type { NearbyDriversResponse } from '@panter/contracts';
import { describe, expect, it } from 'vitest';
import { TrackingUnavailableError } from '../../src/modules/tracking/application/ports';
import {
  createRealtimeNearbyClient,
  INTERNAL_KEY_HEADER,
} from '../../src/modules/tracking/infrastructure/realtime-nearby-client';

const QUERY = {
  center: { lat: 1.0295, lng: -76.6165 },
  radiusMeters: 2000,
  limit: 50,
} as const;

function response(body: NearbyDriversResponse): NearbyDriversResponse {
  return body;
}

const okBody = response({
  drivers: [],
  center: QUERY.center,
  radiusMeters: QUERY.radiusMeters,
  generatedAt: 1_700_000_000_000,
});

/** Fetcher simulado que registra lo que se le pide y responde lo indicado. */
function fakeFetcher(respond: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  return {
    calls,
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return respond(url, init);
    }) as unknown as Fetcher['fetch'],
  };
}

describe('createRealtimeNearbyClient', () => {
  it('lanza TrackingUnavailable sin clave interna, sin llamar a realtime', async () => {
    const fetcher = fakeFetcher(() => Response.json(okBody));
    const client = createRealtimeNearbyClient(fetcher, undefined);
    await expect(client.nearby(QUERY)).rejects.toBeInstanceOf(TrackingUnavailableError);
    expect(fetcher.calls).toHaveLength(0);
  });

  it('envía la clave interna y los parámetros, y devuelve la respuesta', async () => {
    const fetcher = fakeFetcher(() => Response.json(okBody));
    const client = createRealtimeNearbyClient(fetcher, 'secreta');
    const result = await client.nearby({ ...QUERY, vehicleType: 'TAXI' });
    expect(result).toEqual(okBody);

    const call = fetcher.calls[0]!;
    const url = new URL(call.url);
    expect(url.pathname).toBe('/internal/drivers/nearby');
    expect(url.searchParams.get('lat')).toBe('1.0295');
    expect(url.searchParams.get('lng')).toBe('-76.6165');
    expect(url.searchParams.get('radius')).toBe('2000');
    expect(url.searchParams.get('vehicleType')).toBe('TAXI');
    const headers = new Headers(call.init?.headers);
    expect(headers.get(INTERNAL_KEY_HEADER)).toBe('secreta');
  });

  it('lanza TrackingUnavailable ante un estado no 2xx', async () => {
    const client = createRealtimeNearbyClient(
      fakeFetcher(() => new Response('no', { status: 503 })),
      'secreta',
    );
    await expect(client.nearby(QUERY)).rejects.toBeInstanceOf(TrackingUnavailableError);
  });

  it('lanza TrackingUnavailable ante un cuerpo inesperado', async () => {
    const client = createRealtimeNearbyClient(
      fakeFetcher(() => Response.json({ cualquier: 'cosa' })),
      'secreta',
    );
    await expect(client.nearby(QUERY)).rejects.toBeInstanceOf(TrackingUnavailableError);
  });

  it('lanza TrackingUnavailable ante un error de red o timeout (fetch rechazado)', async () => {
    const client = createRealtimeNearbyClient(
      fakeFetcher(() => Promise.reject(new DOMException('abort', 'AbortError'))),
      'secreta',
      10,
    );
    await expect(client.nearby(QUERY)).rejects.toBeInstanceOf(TrackingUnavailableError);
  });
});
