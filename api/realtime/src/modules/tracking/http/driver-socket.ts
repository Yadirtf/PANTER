import { ActiveMode, VehicleTypeSchema } from '@panter/contracts';
import type { Env } from '../../../env';
import {
  ACCEPT_PROTOCOL_HEADER,
  DRIVER_ID_HEADER,
  VEHICLE_TYPE_HEADER,
} from '../../../objects/driver-tracker';
import { createAccessTokenVerifier } from '../../../shared/auth/access-token-verifier';
import { extractWsToken } from '../../../shared/auth/ws-token';

const json = (status: number, error: string) => Response.json({ error }, { status });

/**
 * GET /ws/driver (HU-501): abre el WebSocket de rastreo del conductor. Verifica el access token
 * (RS256), exige modo `driver` y enruta al `DriverTracker` del conductor. El token se valida aquí,
 * en el Worker, y el `driverId` se pasa al DO por cabecera interna: el cliente nunca puede
 * suplantarlo.
 */
export async function handleDriverSocket(request: Request, env: Env): Promise<Response> {
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('Se esperaba Upgrade: websocket', { status: 426 });
  }

  const { token, acceptedProtocol } = extractWsToken(request);
  if (!token) return json(401, 'UNAUTHENTICATED');

  const result = await createAccessTokenVerifier(env.JWT_PUBLIC_KEY).verify(token);
  if (!result.ok) {
    if (result.reason === 'not_configured') return json(503, 'TRACKING_UNAVAILABLE');
    return json(401, result.reason === 'expired' ? 'TOKEN_EXPIRED' : 'UNAUTHENTICATED');
  }
  if (result.claims.activeMode !== ActiveMode.DRIVER) return json(403, 'MODE_NOT_ALLOWED');

  const rawVehicle = new URL(request.url).searchParams.get('vehicleType');
  const vehicleType = VehicleTypeSchema.safeParse(rawVehicle).data;

  const headers = new Headers(request.headers);
  headers.set(DRIVER_ID_HEADER, result.claims.sub); // set() pisa cualquier valor del cliente
  if (vehicleType) headers.set(VEHICLE_TYPE_HEADER, vehicleType);
  else headers.delete(VEHICLE_TYPE_HEADER);
  if (acceptedProtocol) headers.set(ACCEPT_PROTOCOL_HEADER, acceptedProtocol);
  else headers.delete(ACCEPT_PROTOCOL_HEADER);

  const forwarded = new Request(request.url, { method: 'GET', headers });
  const stub = env.DRIVER_TRACKER.get(env.DRIVER_TRACKER.idFromName(result.claims.sub));
  return stub.fetch(forwarded);
}
