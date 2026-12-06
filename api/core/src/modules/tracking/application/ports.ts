import type { NearbyDriversQuery, NearbyDriversResponse } from '@panter/contracts';

/**
 * Puerto: consulta de conductores disponibles en un radio (HU-501). Lo implementa un cliente
 * sobre el Service Binding a `panter-realtime`; el caso de uso no sabe cómo viaja la consulta.
 */
export interface NearbyDriversProvider {
  nearby(query: NearbyDriversQuery): Promise<NearbyDriversResponse>;
}

/** El servicio de rastreo no respondió, respondió mal o no está configurado (→ 503). */
export class TrackingUnavailableError extends Error {
  constructor(message = 'El servicio de rastreo no está disponible') {
    super(message);
    this.name = 'TrackingUnavailableError';
  }
}
