/**
 * Escáner de enforcement de autenticación (OWASP API1/API5:2023 Broken Authentication / BOLA).
 * Para cada endpoint marcado como `auth: 'required'`, comprueba que sin token (y con un token
 * basura) la API responda 401/403 y no exponga datos. Detecta rutas protegidas que, por un
 * error de montaje, quedaron abiertas.
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ProbeResponse } from '../core/http';
import type { ScanContext, Scanner } from '../core/scanner';

/** Estados que indican que la ruta rechazó correctamente a un no autenticado. */
const REJECTED = new Set([401, 403]);

export const authEnforcementScanner: Scanner = {
  name: 'auth-enforcement',
  description: 'Rutas protegidas accesibles sin autenticación',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    const findings: Finding[] = [];
    const protectedEndpoints = ctx.endpoints.filter((e) => e.auth === 'required');

    for (const endpoint of protectedEndpoints) {
      // 1) Sin token.
      const anon = await ctx.http.send({ method: endpoint.method, path: endpoint.path });
      if (anon.networkError) continue;
      if (isLeak(anon)) {
        findings.push(leakFinding(this.name, endpoint.method, endpoint.path, anon, 'sin token'));
        continue;
      }

      // 2) Con un token con firma inválida: debe tratarse igual que sin token.
      const forged = await ctx.http.send({
        method: endpoint.method,
        path: endpoint.path,
        headers: { authorization: `Bearer ${FORGED_TOKEN}` },
      });
      if (!forged.networkError && isLeak(forged)) {
        findings.push(
          leakFinding(
            this.name,
            endpoint.method,
            endpoint.path,
            forged,
            'token con firma inválida',
          ),
        );
      }
    }

    return findings;
  },
};

/** JWT bien formado (header/payload/firma en base64url) pero con firma que no verifica. */
const FORGED_TOKEN =
  'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJzdWIiOiJhdHRhY2tlciIsInJvbGVzIjpbIkFETUlOIl0sImFjdGl2ZU1vZGUiOiJwYXNzZW5nZXIifQ.' +
  'ZmFrZS1zaWduYXR1cmU';

/**
 * ¿La respuesta revela que la ruta no exigió autenticación? Un 401/403 es correcto. Un 404/405
 * puede ser la ruta inexistente en el objetivo. Cualquier 2xx o un 400/422 (llegó a validar el
 * cuerpo) indica que el middleware de auth no se aplicó.
 */
function isLeak(res: ProbeResponse): boolean {
  if (REJECTED.has(res.status)) return false;
  if (res.status === 404 || res.status === 405) return false;
  return res.status >= 200 && res.status < 500;
}

function leakFinding(
  scanner: string,
  method: string,
  path: string,
  res: ProbeResponse,
  variant: string,
): Finding {
  const severity = path.startsWith('/admin') ? Severity.CRITICAL : Severity.HIGH;
  return makeFinding({
    id: 'auth-not-enforced',
    scanner,
    severity,
    title: `Ruta protegida accesible (${variant}): ${method} ${path}`,
    description:
      `\`${method} ${path}\` debería exigir autenticación (requireAuth) y responder 401/403, pero ` +
      `respondió ${res.status} con ${variant}. La protección no se está aplicando.`,
    remediation:
      'Verifica que la ruta se monte con `requireAuth()` (y `requireRole` donde aplique) en ' +
      '`api/core/src/index.ts` y en el router del módulo.',
    evidence: {
      request: `${method} ${path} (${variant})`,
      expected: '401 UNAUTHENTICATED o 403 FORBIDDEN',
      observed: `HTTP ${res.status}`,
    },
    references: ['OWASP API1:2023', 'OWASP API5:2023', 'CWE-285'],
  });
}
