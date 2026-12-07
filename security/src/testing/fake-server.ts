/**
 * Servidor de prueba en memoria: convierte un manejador en un `FetchLike` que los escáneres
 * consumen sin red. Permite construir un objetivo "seguro" (responde como debe) y uno
 * "vulnerable" (reproduce cada debilidad) para verificar que cada escáner acierta y no da falsos
 * positivos. Solo se usa en pruebas.
 */
import type { FetchLike } from '../core/http';

export interface FakeRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly headers: Headers;
  readonly body: string | null;
}

export interface FakeReply {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
}

export type FakeHandler = (req: FakeRequest) => FakeReply;

/** Crea un `FetchLike` a partir de un manejador. Ignora el host; enruta por método y ruta. */
export function makeFetch(handler: FakeHandler): FetchLike {
  return async (input, init) => {
    const url = new URL(input);
    const req: FakeRequest = {
      method: (init?.method ?? 'GET').toUpperCase(),
      path: url.pathname,
      query: url.searchParams,
      headers: new Headers((init?.headers as Record<string, string>) ?? {}),
      body: typeof init?.body === 'string' ? init.body : null,
    };
    const reply = handler(req);
    const status = reply.status ?? 200;
    // 204/205/304 no admiten cuerpo en el constructor de Response.
    const nullBody = status === 204 || status === 205 || status === 304;
    return new Response(nullBody ? null : (reply.body ?? ''), {
      status,
      headers: reply.headers ?? {},
    });
  };
}

/** Llave pública RSA de ejemplo (JWKS) para las pruebas de confusión de algoritmo. */
export const SAMPLE_JWK = {
  kty: 'RSA',
  use: 'sig',
  alg: 'RS256',
  kid: 'panter-test-1',
  n: 'sXch9x1234fakemodulusfortestingonlynotarealkeyAQABsXch9x1234',
  e: 'AQAB',
};

/** Cabeceras de seguridad que un servidor correcto incluye. */
export const SECURE_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};

/**
 * Objetivo seguro: rutas protegidas responden 401 sin token válido, CORS no refleja orígenes,
 * cabeceras presentes, teselas con lista blanca, errores genéricos. Ningún escáner debe
 * reportar nada contra este servidor.
 */
export function securePanterHandler(): FakeHandler {
  const protectedPaths = new Set([
    '/me',
    '/me/driver',
    '/me/mode',
    '/routes',
    '/fares/estimate',
    '/areas',
    '/places',
    '/drivers/nearby',
    '/admin/users',
    '/admin/fares',
    '/admin/drivers',
  ]);
  return (req) => {
    if (req.method === 'OPTIONS') return { status: 204, headers: SECURE_HEADERS };
    if (req.method === 'TRACE') return { status: 405, headers: SECURE_HEADERS };

    if (req.path === '/health') {
      return {
        status: 200,
        headers: { ...SECURE_HEADERS, 'content-type': 'application/json' },
        body: '{"service":"panter-api"}',
      };
    }
    if (req.path === '/.well-known/jwks.json') {
      return { status: 200, headers: SECURE_HEADERS, body: JSON.stringify({ keys: [SAMPLE_JWK] }) };
    }
    if (req.path.startsWith('/tiles/')) {
      const file = req.path.slice('/tiles/'.length);
      const allowed = /^(basemap\.json|panter-\d{8}\.pmtiles)$/.test(file);
      return allowed
        ? { status: 200, headers: SECURE_HEADERS, body: '{}' }
        : { status: 404, headers: SECURE_HEADERS, body: '{"error":{"code":"NOT_FOUND"}}' };
    }
    if (protectedPaths.has(req.path)) {
      // Rechaza siempre: sin token, token basura o cualquier JWT no emitido por el servidor.
      return { status: 401, headers: SECURE_HEADERS, body: '{"error":{"code":"UNAUTHENTICATED"}}' };
    }
    if (req.path.startsWith('/auth/')) {
      // Valida el cuerpo y responde genérico; aplica rate limiting tras varios intentos.
      return {
        status: 400,
        headers: SECURE_HEADERS,
        body: '{"error":{"code":"VALIDATION_ERROR"}}',
      };
    }
    return { status: 404, headers: SECURE_HEADERS, body: '{"error":{"code":"NOT_FOUND"}}' };
  };
}
