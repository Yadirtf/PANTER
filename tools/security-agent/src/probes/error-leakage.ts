import type { Probe } from '../core/types';
import { Severity } from '../core/types';
import { finding, looksLikeLeak } from './helpers';

/**
 * Envía cuerpos malformados a un endpoint público (POST /auth/otp/request) y comprueba que la
 * respuesta sea un error limpio y uniforme, sin pila ni rutas del servidor. Un 500 con traza
 * revela detalles internos aprovechables.
 */
export const errorLeakageProbe: Probe = {
  id: 'error-leakage',
  title: 'Los errores no filtran detalles internos',
  category: 'Exposición de información',
  async run(ctx) {
    const url = `${ctx.target.apiBaseUrl}/auth/otp/request`;
    const res = await ctx.http.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ esto no es json valido',
      timeoutMs: ctx.timeoutMs,
    });
    const findings = [];
    if (res.status >= 500) {
      findings.push(
        finding(
          this.id,
          Severity.MEDIUM,
          'Cuerpo malformado produce 5xx',
          `Un JSON inválido debería dar 400, no ${res.status}.`,
          { evidence: `POST /auth/otp/request (JSON roto) → ${res.status}` },
        ),
      );
    }
    if (looksLikeLeak(res.bodyText)) {
      findings.push(
        finding(
          this.id,
          Severity.HIGH,
          'La respuesta de error filtra detalles internos',
          'El cuerpo contiene algo parecido a una pila o a rutas del servidor.',
          {
            evidence: res.bodyText.slice(0, 200),
            remediation:
              'Responder siempre { error: { code, message } } y registrar la pila solo en logs.',
          },
        ),
      );
    }
    return findings;
  },
};
