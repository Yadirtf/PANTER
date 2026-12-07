import { TRACKING_WS_SUBPROTOCOL } from '@panter/contracts';

export interface WsTokenResult {
  token: string | null;
  /** Subprotocolos que hay que confirmar en la respuesta 101, si el cliente ofreció alguno. */
  acceptedProtocol: string | null;
}

/**
 * Extrae el access token de una petición de upgrade WebSocket. Los navegadores no permiten
 * cabeceras personalizadas en el handshake, así que se admite también por subprotocolo:
 *
 *   new WebSocket(url, ['panter.tracking.v1', 'bearer.' + accessToken])
 *
 * Preferencia: cabecera `Authorization: Bearer <token>` (la usa la app móvil); si no está, el
 * valor `bearer.<token>` dentro de `Sec-WebSocket-Protocol`. El token NO se acepta por query
 * string para no filtrarlo en logs de acceso.
 */
export function extractWsToken(request: Request): WsTokenResult {
  const authHeader = request.headers.get('Authorization');
  const fromHeader = /^Bearer\s+(\S+)\s*$/i.exec(authHeader ?? '')?.[1] ?? null;

  const offered = (request.headers.get('Sec-WebSocket-Protocol') ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const bearerProto = offered.find((p) => p.startsWith('bearer.'));
  const fromProtocol = bearerProto ? bearerProto.slice('bearer.'.length) : null;

  // Si el cliente ofreció el subprotocolo de rastreo, hay que devolverlo en la respuesta 101.
  const acceptedProtocol = offered.includes(TRACKING_WS_SUBPROTOCOL)
    ? TRACKING_WS_SUBPROTOCOL
    : null;

  return { token: fromHeader ?? fromProtocol ?? null, acceptedProtocol };
}
