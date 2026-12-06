import { NearbyDriversResponseSchema, type NearbyDriversQuery } from '@panter/contracts';
import type { NearbyDriversProvider } from '../application/ports';
import { TrackingUnavailableError } from '../application/ports';

export const REALTIME_NEARBY_URL = 'https://realtime/internal/drivers/nearby';
export const REALTIME_NEARBY_TIMEOUT_MS = 1500;
export const INTERNAL_KEY_HEADER = 'X-Internal-Key';

/**
 * Cliente del índice de cercanía sobre el Service Binding `REALTIME` (HU-501). Autentica la
 * llamada interna con `INTERNAL_API_KEY` (cabecera `X-Internal-Key`), que solo conocen api-core y
 * realtime. Sin la clave, o ante cualquier fallo (timeout, red, estado no 2xx, cuerpo inesperado),
 * lanza `TrackingUnavailableError` para que la capa HTTP responda 503.
 */
export function createRealtimeNearbyClient(
  realtime: Pick<Fetcher, 'fetch'>,
  internalKey: string | undefined,
  timeoutMs = REALTIME_NEARBY_TIMEOUT_MS,
): NearbyDriversProvider {
  return {
    async nearby(query: NearbyDriversQuery) {
      if (!internalKey) throw new TrackingUnavailableError('INTERNAL_API_KEY no está configurada');

      const url = new URL(REALTIME_NEARBY_URL);
      url.searchParams.set('lat', String(query.center.lat));
      url.searchParams.set('lng', String(query.center.lng));
      url.searchParams.set('radius', String(query.radiusMeters));
      url.searchParams.set('limit', String(query.limit));
      if (query.vehicleType) url.searchParams.set('vehicleType', query.vehicleType);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await realtime.fetch(url.toString(), {
          headers: { [INTERNAL_KEY_HEADER]: internalKey },
          signal: controller.signal,
        });
        if (!res.ok) throw new TrackingUnavailableError();
        const parsed = NearbyDriversResponseSchema.safeParse(await res.json());
        if (!parsed.success) throw new TrackingUnavailableError('Respuesta de realtime inesperada');
        return parsed.data;
      } catch (error) {
        if (error instanceof TrackingUnavailableError) throw error;
        throw new TrackingUnavailableError();
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
