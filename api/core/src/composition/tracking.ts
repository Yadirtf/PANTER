import type { Env } from '../env';
import {
  makeGetNearbyDrivers,
  type GetNearbyDrivers,
} from '../modules/tracking/application/get-nearby-drivers';
import type { NearbyDriversProvider } from '../modules/tracking/application/ports';
import type { TrackingFactories } from '../modules/tracking/http/routes';
import { createRealtimeNearbyClient } from '../modules/tracking/infrastructure/realtime-nearby-client';

/** Adaptadores reemplazables en pruebas (proveedor de cercanía simulado). */
export interface TrackingOverrides {
  provider?: (env: Env) => NearbyDriversProvider;
}

/** Caso de uso "conductores cercanos" armado para el request (HU-501). */
export function buildGetNearbyDrivers(
  env: Env,
  overrides: TrackingOverrides = {},
): GetNearbyDrivers {
  const provider =
    overrides.provider?.(env) ?? createRealtimeNearbyClient(env.REALTIME, env.INTERNAL_API_KEY);
  return makeGetNearbyDrivers({ provider });
}

/** Raíz de composición del módulo tracking. */
export function buildTrackingFactories(overrides: TrackingOverrides = {}): TrackingFactories {
  return { getNearbyDrivers: (env) => buildGetNearbyDrivers(env, overrides) };
}
