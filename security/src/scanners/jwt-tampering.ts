/**
 * Escáner de manipulación de JWT (OWASP API2:2023 Broken Authentication). Intenta las dos
 * debilidades clásicas de verificación de tokens contra una ruta protegida:
 *
 * 1. `alg: none` — un token sin firma; el servidor debe rechazarlo.
 * 2. Confusión de algoritmo RS256→HS256 — firmar un HS256 usando la llave pública (publicada en
 *    el JWKS) como secreto; el servidor debe aceptar solo RS256.
 *
 * Son tokens que un servidor correcto rechaza con 401. Si alguno es aceptado (respuesta distinta
 * de 401/403), es una vulnerabilidad crítica de suplantación.
 */
import { createHmac } from 'node:crypto';
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ProbeResponse } from '../core/http';
import type { ScanContext, Scanner } from '../core/scanner';

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

/** Payload de un supuesto ADMIN, para que "colar" el token tenga impacto evidente. */
const FORGED_CLAIMS = {
  sub: '00000000-0000-0000-0000-000000000000',
  roles: ['ADMIN'],
  activeMode: 'passenger',
  iss: 'panter-api',
  aud: 'panter',
  exp: Math.floor(Date.now() / 1000) + 3600,
};

/** Token con `alg: none` y sin firma. */
function noneToken(): string {
  const header = b64url(JSON.stringify({ alg: 'none', typ: 'JWT' }));
  const payload = b64url(JSON.stringify(FORGED_CLAIMS));
  return `${header}.${payload}.`;
}

/** Token HS256 firmado con `secret` (prueba de confusión de algoritmo). */
function hs256Token(secret: string): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify(FORGED_CLAIMS));
  const data = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${signature}`;
}

/** Elige una ruta protegida simple para las pruebas (GET /me si existe). */
function targetPath(ctx: ScanContext): string {
  const me = ctx.endpoints.find((e) => e.path === '/me' && e.auth === 'required');
  return (me ?? ctx.endpoints.find((e) => e.auth === 'required'))?.path ?? '/me';
}

const accepted = (res: ProbeResponse) => res.status >= 200 && res.status < 400;

export const jwtTamperingScanner: Scanner = {
  name: 'jwt-tampering',
  description: 'Verificación de JWT débil (alg:none y confusión RS256→HS256)',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    const path = targetPath(ctx);
    const findings: Finding[] = [];

    // 1) alg:none
    const none = await ctx.http.send({
      method: 'GET',
      path,
      headers: { authorization: `Bearer ${noneToken()}` },
    });
    if (!none.networkError && accepted(none)) {
      findings.push(
        makeFinding({
          id: 'jwt-alg-none-accepted',
          scanner: this.name,
          severity: Severity.CRITICAL,
          title: 'Se acepta un JWT con alg:none',
          description:
            'La API aceptó un token sin firma (`alg: none`). Cualquiera puede forjar un token con ' +
            'rol ADMIN y suplantar a cualquier usuario.',
          remediation:
            'Verifica los tokens con una lista explícita de algoritmos permitidos ' +
            '(`algorithms: ["RS256"]`) y nunca aceptes `none`.',
          evidence: {
            request: `GET ${path} (alg:none)`,
            expected: '401 UNAUTHENTICATED',
            observed: `HTTP ${none.status} (token aceptado)`,
          },
          references: ['OWASP API2:2023', 'CWE-347'],
        }),
      );
    }

    // 2) Confusión RS256→HS256 con la llave pública del JWKS como secreto.
    const publicKey = await fetchJwksPublicKeyPem(ctx);
    const secrets = publicKey ? [publicKey] : [];
    // Variante adicional: algunos servidores mal configurados aceptan un secreto trivial.
    secrets.push('secret');
    for (const secret of secrets) {
      const res = await ctx.http.send({
        method: 'GET',
        path,
        headers: { authorization: `Bearer ${hs256Token(secret)}` },
      });
      if (!res.networkError && accepted(res)) {
        findings.push(
          makeFinding({
            id: 'jwt-algorithm-confusion',
            scanner: this.name,
            severity: Severity.CRITICAL,
            title: 'Confusión de algoritmo RS256→HS256',
            description:
              'La API aceptó un token HS256 firmado con una llave previsible (la llave pública o un ' +
              'secreto trivial). Un atacante puede forjar tokens válidos.',
            remediation: 'Restringe la verificación a `algorithms: ["RS256"]`.',
            evidence: {
              request: `GET ${path} (HS256 forjado)`,
              expected: '401 UNAUTHENTICATED (solo se acepta RS256)',
              observed: `HTTP ${res.status} (token aceptado)`,
            },
            references: ['OWASP API2:2023', 'CWE-347'],
          }),
        );
        break; // un hallazgo basta
      }
    }

    return findings;
  },
};

/** Descarga el JWKS y reconstruye el PEM de la llave pública RSA (para la prueba de confusión). */
async function fetchJwksPublicKeyPem(ctx: ScanContext): Promise<string | null> {
  const res = await ctx.http.send({ method: 'GET', path: '/.well-known/jwks.json' });
  if (res.networkError || !res.ok) return null;
  try {
    const jwks = JSON.parse(res.bodyText) as { keys?: { kty?: string; n?: string; e?: string }[] };
    const rsa = jwks.keys?.find((k) => k.kty === 'RSA' && k.n && k.e);
    if (!rsa?.n || !rsa.e) return null;
    const { createPublicKey } = await import('node:crypto');
    const key = createPublicKey({ key: { kty: 'RSA', n: rsa.n, e: rsa.e }, format: 'jwk' });
    return key.export({ type: 'spki', format: 'pem' }).toString();
  } catch {
    return null;
  }
}
