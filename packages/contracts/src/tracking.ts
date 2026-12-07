import { z } from 'zod';
import { VehicleTypeSchema } from './enums';
import { LatLngSchema } from './geo';

/**
 * Protocolo de rastreo en vivo (HU-501, §3.2). El conductor abre un WebSocket autenticado con
 * su access token en modo `driver` contra `panter-realtime` y envía su posición; el servidor la
 * guarda (última posición por conductor) y la indexa por celda geohash en `ZoneIndex` para poder
 * consultar los conductores disponibles en un radio (matching HU-603, flota en vivo HU-504).
 *
 * Todos los esquemas viven aquí para que api, realtime, web y app compartan exactamente el mismo
 * contrato sin acoplar sus despliegues.
 */

/** Precisión del geohash con el que `ZoneIndex` agrupa conductores (celda ≈ 1,2 km × 0,6 km). */
export const TRACKING_GEOHASH_PRECISION = 6;

/** Sin mensajes por este tiempo, el conductor pasa a desconectado y sale del índice. */
export const DRIVER_STALE_MS = 60_000;

/** Intervalo sugerido de latido del cliente; holgado frente a `DRIVER_STALE_MS`. */
export const DRIVER_HEARTBEAT_MS = 15_000;

/** Posiciones más frecuentes que esto se descartan (anti-flood); la app envía a 1,5 s mínimo. */
export const MIN_POSITION_INTERVAL_MS = 500;

/** Radio por defecto y máximo de la consulta de cercanía (HU-603 busca en 2 km y amplía). */
export const NEARBY_DEFAULT_RADIUS_METERS = 2_000;
export const NEARBY_MAX_RADIUS_METERS = 10_000;
export const NEARBY_MAX_RESULTS = 50;

/** Subprotocolo WebSocket; el token viaja como segundo valor `bearer.<token>` cuando no hay header. */
export const TRACKING_WS_SUBPROTOCOL = 'panter.tracking.v1';

/** Rutas HTTP del rastreo en panter-api. */
export const TrackingRoutes = {
  /** GET: conductores disponibles en un radio (solo DISPATCHER/ADMIN). */
  NEARBY: '/drivers/nearby',
} as const;

// --------------------------------------------------------------------------------------------
// Mensajes del conductor hacia el servidor
// --------------------------------------------------------------------------------------------

/** Posición GPS del conductor. `at` es el reloj del cliente en epoch ms. */
export const DriverPositionMessageSchema = z.object({
  type: z.literal('position'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Rumbo en grados [0, 360). */
  headingDeg: z.number().min(0).max(360).optional(),
  /** Velocidad en km/h. */
  speedKph: z.number().min(0).max(400).optional(),
  /** Precisión del GPS en metros. */
  accuracyMeters: z.number().min(0).max(10_000).optional(),
  at: z.number().int().nonnegative(),
});
export type DriverPositionMessage = z.infer<typeof DriverPositionMessageSchema>;

/**
 * Disponibilidad del conductor (interruptor de HU-502). `available:false` lo retira del índice
 * sin cerrar la conexión. El `vehicleType` permite filtrar en la consola (HU-504) y el matching.
 */
export const DriverAvailabilityMessageSchema = z.object({
  type: z.literal('available'),
  available: z.boolean(),
  vehicleType: VehicleTypeSchema.optional(),
});
export type DriverAvailabilityMessage = z.infer<typeof DriverAvailabilityMessageSchema>;

export const DriverMessageSchema = z.discriminatedUnion('type', [
  DriverPositionMessageSchema,
  DriverAvailabilityMessageSchema,
]);
export type DriverMessage = z.infer<typeof DriverMessageSchema>;

// --------------------------------------------------------------------------------------------
// Mensajes del servidor hacia el conductor
// --------------------------------------------------------------------------------------------

export const TrackingServerReadySchema = z.object({
  type: z.literal('ready'),
  driverId: z.uuid(),
  staleAfterMs: z.number().int().positive(),
  heartbeatMs: z.number().int().positive(),
});

export const TrackingServerAckSchema = z.object({
  type: z.literal('ack'),
  at: z.number().int().nonnegative(),
});

export const TrackingErrorCode = {
  INVALID_MESSAGE: 'invalid_message',
  TOO_FREQUENT: 'too_frequent',
} as const;
export type TrackingErrorCode = (typeof TrackingErrorCode)[keyof typeof TrackingErrorCode];

export const TrackingServerErrorSchema = z.object({
  type: z.literal('error'),
  code: z.enum(TrackingErrorCode),
  message: z.string(),
});

export const TrackingServerMessageSchema = z.discriminatedUnion('type', [
  TrackingServerReadySchema,
  TrackingServerAckSchema,
  TrackingServerErrorSchema,
]);
export type TrackingServerMessage = z.infer<typeof TrackingServerMessageSchema>;

// --------------------------------------------------------------------------------------------
// Consulta de conductores cercanos (api-core → realtime; respuesta de GET /drivers/nearby)
// --------------------------------------------------------------------------------------------

/** Parámetros de la consulta de cercanía, ya convertidos desde la query string. */
export const NearbyDriversQuerySchema = z.object({
  center: LatLngSchema,
  radiusMeters: z
    .number()
    .positive()
    .max(NEARBY_MAX_RADIUS_METERS)
    .default(NEARBY_DEFAULT_RADIUS_METERS),
  vehicleType: VehicleTypeSchema.optional(),
  limit: z.number().int().positive().max(NEARBY_MAX_RESULTS).default(NEARBY_MAX_RESULTS),
});
export type NearbyDriversQuery = z.infer<typeof NearbyDriversQuerySchema>;

export const NearbyDriverSchema = z.object({
  driverId: z.uuid(),
  lat: z.number(),
  lng: z.number(),
  vehicleType: VehicleTypeSchema.optional(),
  /** Distancia en metros entre el centro de la consulta y el conductor. */
  distanceMeters: z.number().nonnegative(),
  /** Última posición recibida (epoch ms, reloj del servidor). */
  lastSeenAt: z.number().int().nonnegative(),
});
export type NearbyDriver = z.infer<typeof NearbyDriverSchema>;

export const NearbyDriversResponseSchema = z.object({
  drivers: z.array(NearbyDriverSchema),
  center: LatLngSchema,
  radiusMeters: z.number().positive(),
  /** Momento en que el índice resolvió la consulta (epoch ms). */
  generatedAt: z.number().int().nonnegative(),
});
export type NearbyDriversResponse = z.infer<typeof NearbyDriversResponseSchema>;
