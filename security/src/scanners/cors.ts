/**
 * Escáner de CORS (OWASP API8:2023). Verifica que la API no refleje cualquier origen ni combine
 * `Access-Control-Allow-Origin: *` con credenciales, lo que permitiría a cualquier sitio leer
 * respuestas autenticadas desde el navegador de la víctima.
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ScanContext, Scanner } from '../core/scanner';

const EVIL_ORIGIN = 'https://attacker.example.com';

export const corsScanner: Scanner = {
  name: 'cors',
  description: 'Política CORS permisiva (reflejo de origen o comodín con credenciales)',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    const findings: Finding[] = [];

    // Preflight con un origen arbitrario: un servidor seguro no debe autorizarlo.
    const res = await ctx.http.send({
      method: 'OPTIONS',
      path: '/me',
      headers: {
        origin: EVIL_ORIGIN,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'authorization',
      },
    });
    if (res.networkError) return findings;

    const allowOrigin = res.headers.get('access-control-allow-origin');
    const allowCredentials = res.headers.get('access-control-allow-credentials');

    if (allowOrigin === EVIL_ORIGIN) {
      const withCreds = allowCredentials?.toLowerCase() === 'true';
      findings.push(
        makeFinding({
          id: 'cors-origin-reflected',
          scanner: this.name,
          severity: withCreds ? Severity.HIGH : Severity.MEDIUM,
          title: 'CORS refleja orígenes arbitrarios',
          description:
            `La API devolvió \`Access-Control-Allow-Origin: ${EVIL_ORIGIN}\` para un origen que no ` +
            `está en la allowlist${withCreds ? ', y además permite credenciales' : ''}. Un sitio ` +
            'malicioso podría leer respuestas de la API desde el navegador de la víctima.',
          remediation:
            'Devuelve `Access-Control-Allow-Origin` solo para los orígenes de `CORS_ORIGINS`; ' +
            'nunca reflejes el Origin entrante sin validarlo.',
          evidence: {
            request: `${res.request} (Origin: ${EVIL_ORIGIN})`,
            expected: 'Sin Access-Control-Allow-Origin para un origen no autorizado',
            observed: `Access-Control-Allow-Origin: ${allowOrigin}; Allow-Credentials: ${allowCredentials ?? '(ausente)'}`,
          },
          references: ['OWASP API8:2023', 'CWE-942'],
        }),
      );
    }

    if (allowOrigin === '*' && allowCredentials?.toLowerCase() === 'true') {
      findings.push(
        makeFinding({
          id: 'cors-wildcard-with-credentials',
          scanner: this.name,
          severity: Severity.HIGH,
          title: 'CORS combina comodín con credenciales',
          description:
            '`Access-Control-Allow-Origin: *` junto a `Access-Control-Allow-Credentials: true` es ' +
            'una configuración insegura (los navegadores la rechazan, pero indica un error de política).',
          remediation: 'No uses `*` cuando permitas credenciales; enumera los orígenes exactos.',
          evidence: {
            request: res.request,
            expected: 'Origen exacto, no comodín, cuando hay credenciales',
            observed: `Access-Control-Allow-Origin: *; Allow-Credentials: true`,
          },
          references: ['OWASP API8:2023', 'CWE-942'],
        }),
      );
    }

    return findings;
  },
};
