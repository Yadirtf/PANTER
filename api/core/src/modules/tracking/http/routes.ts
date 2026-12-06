import { createRoute, z } from '@hono/zod-openapi';
import {
  NearbyDriversQuerySchema,
  NearbyDriversResponseSchema,
  Role,
  TrackingRoutes,
  VehicleTypeSchema,
} from '@panter/contracts';
import type { MiddlewareHandler } from 'hono';
import type { AppBindings, Env } from '../../../env';
import { AppError } from '../../../shared/errors/app-error';
import { createRouter } from '../../../shared/http/create-app';
import { ErrorSchema } from '../../../shared/http/schemas';
import { requireRole } from '../../auth/http/authorize';
import type { GetNearbyDrivers } from '../application/get-nearby-drivers';
import { TrackingUnavailableError } from '../application/ports';

/** Fábricas del módulo tracking (raíz de composición). */
export interface TrackingFactories {
  getNearbyDrivers: (env: Env) => GetNearbyDrivers;
}

const json = <T>(schema: T) => ({ 'application/json': { schema } });
const error = (description: string) => ({ description, content: json(ErrorSchema) });

const QuerySchema = z.object({
  at: z.string().openapi({ example: '1.0295,-76.6165', description: 'Centro, formato lat,lng' }),
  radius: z.coerce
    .number()
    .optional()
    .openapi({ example: 2000, description: 'Radio en metros (por defecto 2000, máximo 10000)' }),
  vehicleType: VehicleTypeSchema.optional().openapi({ example: 'MOTOTAXI' }),
  limit: z.coerce.number().optional().openapi({ example: 20 }),
});

const LatLngText = z
  .string()
  .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, { error: 'Usa el formato lat,lng' })
  .transform((s) => {
    const [lat, lng] = s.split(',').map(Number);
    return { lat: lat!, lng: lng! };
  });

/**
 * GET /drivers/nearby (HU-501): conductores disponibles alrededor de un punto, leídos del índice
 * en vivo de panter-realtime. Solo personal de despacho o administración (consola de flota HU-504
 * y despacho HU-608); el matching automático (HU-603) usará el mismo índice por Service Binding.
 */
export function trackingRoutes(
  build: TrackingFactories,
  requireAuth: () => MiddlewareHandler<AppBindings>,
) {
  const route = createRoute({
    method: 'get',
    path: TrackingRoutes.NEARBY,
    tags: ['tiempo real'],
    summary: 'Conductores disponibles en un radio',
    description:
      'Conductores conectados y disponibles dentro del radio (por defecto 2 km, máximo 10 km), ' +
      'de más cerca a más lejos, con su última posición, tipo de vehículo y distancia. Solo ' +
      'DISPATCHER o ADMIN. Un conductor sale del índice tras 60 s sin enviar posición.',
    security: [{ bearerAuth: [] }],
    middleware: [requireAuth(), requireRole(Role.DISPATCHER, Role.ADMIN)],
    request: { query: QuerySchema },
    responses: {
      200: { description: 'Conductores cercanos', content: json(NearbyDriversResponseSchema) },
      400: error('VALIDATION_ERROR: parámetros inválidos'),
      401: error('UNAUTHENTICATED o TOKEN_EXPIRED'),
      403: error('FORBIDDEN: se requiere DISPATCHER o ADMIN'),
      503: error('TRACKING_UNAVAILABLE: realtime caído o sin configurar'),
    },
  });

  return createRouter().openapi(route, async (c) => {
    const raw = c.req.valid('query');
    const center = LatLngText.safeParse(raw.at);
    if (!center.success) {
      throw AppError.validation('El centro debe tener el formato lat,lng', {
        field: 'at',
      });
    }
    const query = NearbyDriversQuerySchema.parse({
      center: center.data,
      ...(raw.radius !== undefined ? { radiusMeters: raw.radius } : {}),
      ...(raw.vehicleType ? { vehicleType: raw.vehicleType } : {}),
      ...(raw.limit !== undefined ? { limit: raw.limit } : {}),
    });
    try {
      const result = await build.getNearbyDrivers(c.env)(query);
      c.header('Cache-Control', 'no-store');
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof TrackingUnavailableError) {
        throw new AppError(
          'TRACKING_UNAVAILABLE',
          'No pudimos consultar la flota en vivo. Intenta de nuevo en unos segundos.',
          { status: 503 },
        );
      }
      throw err;
    }
  });
}
