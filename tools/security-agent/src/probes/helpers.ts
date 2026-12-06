import type { Finding, Severity } from '../core/types';

export function finding(
  probeId: string,
  severity: Severity,
  title: string,
  detail: string,
  extra: { evidence?: string; remediation?: string } = {},
): Finding {
  return { probeId, severity, title, detail, ...extra };
}

function base64url(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

/** JWT con `alg: none` y sin firma (ataque clásico de confusión de algoritmo). */
export function algNoneToken(payload: Record<string, unknown>): string {
  const header = base64url(JSON.stringify({ alg: 'none', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  return `${header}.${body}.`;
}

/** JWT con estructura válida pero firma basura (no verificable con ninguna llave). */
export function garbageSignatureToken(payload: Record<string, unknown>): string {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'x' }));
  const body = base64url(JSON.stringify(payload));
  return `${header}.${body}.${base64url('firma-invalida')}`;
}

export const SAMPLE_CLAIMS = {
  sub: '11111111-1111-4111-8111-111111111111',
  roles: ['ADMIN'],
  activeMode: 'passenger',
  iss: 'panter-api',
  aud: 'panter',
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 3600,
} as const;

/** Un cuerpo de error que no filtra pila ni rutas internas. */
export function looksLikeLeak(bodyText: string): boolean {
  return /\bat \/?\w+.*:\d+:\d+|stack|\/home\/|\/usr\/|node_modules|\bError: .*\n\s+at /i.test(
    bodyText,
  );
}
