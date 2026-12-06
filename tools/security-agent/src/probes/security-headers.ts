import type { Probe } from '../core/types';
import { Severity } from '../core/types';
import { finding } from './helpers';

/**
 * Revisa cabeceras de seguridad en una respuesta pública. En una API JSON para app/web, lo
 * crítico es no combinar CORS abierto con credenciales. Lo demás se reporta como informativo.
 */
export const securityHeadersProbe: Probe = {
  id: 'security-headers',
  title: 'Cabeceras de seguridad y CORS',
  category: 'Configuración',
  async run(ctx) {
    const res = await ctx.http.request(`${ctx.target.apiBaseUrl}/health`, {
      headers: { Origin: 'https://atacante.example' },
      timeoutMs: ctx.timeoutMs,
    });
    const findings = [];
    const allowOrigin = res.headers.get('access-control-allow-origin');
    const allowCreds = res.headers.get('access-control-allow-credentials');
    if (allowOrigin === '*' && allowCreds === 'true') {
      findings.push(
        finding(
          this.id,
          Severity.HIGH,
          'CORS permite cualquier origen con credenciales',
          'Access-Control-Allow-Origin: * junto con Allow-Credentials: true expone sesiones.',
          {
            evidence: `allow-origin: *, allow-credentials: true`,
            remediation: 'Reflejar solo orígenes de la lista blanca (CORS_ORIGINS).',
          },
        ),
      );
    } else if (allowOrigin === 'https://atacante.example') {
      findings.push(
        finding(
          this.id,
          Severity.MEDIUM,
          'CORS refleja un origen no autorizado',
          'El servidor devolvió como permitido un origen arbitrario.',
          {
            evidence: `allow-origin: ${allowOrigin}`,
            remediation: 'Validar el Origin contra CORS_ORIGINS antes de reflejarlo.',
          },
        ),
      );
    }
    return findings;
  },
};
