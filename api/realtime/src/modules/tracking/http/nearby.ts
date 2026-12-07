import { NearbyDriversQuerySchema } from '@panter/contracts';
import type { Env } from '../../../env';
import { ZONE_INDEX_SHARD } from '../../../objects/zone-index';
import { timingSafeEqual } from '../../../shared/security/timing-safe-equal';

/** Cabecera con la clave interna compartida con panter-api. */
export const INTERNAL_KEY_HEADER = 'X-Internal-Key';

const json = (status: number, body: unknown) => Response.json(body, { status });

/**
 * GET /internal/drivers/nearby (HU-501): consulta de conductores disponibles en un radio. Solo la
 * usa panter-api por Service Binding; exige la clave interna `X-Internal-Key`. No es parte de la
 * superficie pública: sin clave configurada responde 503 y con clave incorrecta 401.
 */
export async function handleInternalNearby(request: Request, env: Env): Promise<Response> {
  if (!env.INTERNAL_API_KEY) return json(503, { error: 'TRACKING_UNAVAILABLE' });

  const provided = request.headers.get(INTERNAL_KEY_HEADER);
  if (!provided || !timingSafeEqual(provided, env.INTERNAL_API_KEY)) {
    return json(401, { error: 'UNAUTHENTICATED' });
  }

  const url = new URL(request.url);
  const lat = Number(url.searchParams.get('lat'));
  const lng = Number(url.searchParams.get('lng'));
  const radiusRaw = url.searchParams.get('radius');
  const limitRaw = url.searchParams.get('limit');
  const vehicleType = url.searchParams.get('vehicleType') ?? undefined;

  const query = NearbyDriversQuerySchema.safeParse({
    center: { lat, lng },
    ...(radiusRaw !== null ? { radiusMeters: Number(radiusRaw) } : {}),
    ...(limitRaw !== null ? { limit: Number(limitRaw) } : {}),
    ...(vehicleType ? { vehicleType } : {}),
  });
  if (!query.success) return json(400, { error: 'VALIDATION_ERROR' });

  const stub = env.ZONE_INDEX.get(env.ZONE_INDEX.idFromName(ZONE_INDEX_SHARD));
  const result = await stub.nearby({
    center: query.data.center,
    radiusMeters: query.data.radiusMeters,
    ...(query.data.vehicleType ? { vehicleType: query.data.vehicleType } : {}),
    limit: query.data.limit,
  });
  return json(200, result);
}
