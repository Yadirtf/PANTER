import type { DriverTracker } from './objects/driver-tracker';
import type { OpsHub } from './objects/ops-hub';
import type { TripRoom } from './objects/trip-room';
import type { ZoneIndex } from './objects/zone-index';

/** Bindings del Worker panter-realtime (ver wrangler.jsonc). */
export interface Env {
  APP_VERSION?: string;
  GIT_COMMIT?: string;
  DRIVER_TRACKER: DurableObjectNamespace<DriverTracker>;
  ZONE_INDEX: DurableObjectNamespace<ZoneIndex>;
  TRIP_ROOM: DurableObjectNamespace<TripRoom>;
  OPS_HUB: DurableObjectNamespace<OpsHub>;
  /**
   * Secreto (HU-501): llave pública RS256 en PEM SPKI de panter-api. Verifica el access token del
   * WebSocket del conductor sin llamar de vuelta a la API. Es la misma JWT_PUBLIC_KEY que publica
   * el JWKS de api-core. Sin ella, /ws/driver responde 503.
   */
  JWT_PUBLIC_KEY?: string;
  /**
   * Secreto (HU-501): clave compartida con panter-api para la consulta interna de cercanía
   * (GET /internal/drivers/nearby, solo vía Service Binding). Sin ella, el endpoint responde 503.
   */
  INTERNAL_API_KEY?: string;
}
