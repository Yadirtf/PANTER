import type { NearbyDriversQuery, NearbyDriversResponse } from '@panter/contracts';
import type { NearbyDriversProvider } from './ports';

/**
 * Caso de uso "conductores cercanos" (HU-501): consulta el índice en vivo de `panter-realtime`.
 * Hoy solo delega en el proveedor; se deja como caso de uso propio porque el matching (HU-603) y
 * la consola (HU-504) añadirán aquí el enriquecimiento (nombre, placa, calificación) sin tocar la
 * capa HTTP ni la de infraestructura.
 */
export type GetNearbyDrivers = (query: NearbyDriversQuery) => Promise<NearbyDriversResponse>;

export function makeGetNearbyDrivers(deps: { provider: NearbyDriversProvider }): GetNearbyDrivers {
  return (query) => deps.provider.nearby(query);
}
