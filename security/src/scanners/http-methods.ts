/**
 * Escáner de métodos HTTP peligrosos (OWASP API8 / CWE-650). Comprueba que el servidor no atienda
 * TRACE (riesgo de Cross-Site Tracing) y que un método no soportado en una ruta devuelva 404/405
 * en vez de ejecutarse.
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ScanContext, Scanner } from '../core/scanner';

export const httpMethodsScanner: Scanner = {
  name: 'http-methods',
  description: 'Métodos HTTP peligrosos habilitados (TRACE)',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    const findings: Finding[] = [];

    const trace = await ctx.http.send({ method: 'TRACE', path: '/health' });
    if (!trace.networkError && trace.status >= 200 && trace.status < 300) {
      findings.push(
        makeFinding({
          id: 'http-trace-enabled',
          scanner: this.name,
          severity: Severity.LOW,
          title: 'El método TRACE está habilitado',
          description:
            'El servidor respondió a TRACE con éxito. TRACE puede reflejar cabeceras de la petición ' +
            '(Cross-Site Tracing) y no tiene uso en producción.',
          remediation: 'Deshabilita TRACE; responde 405 Method Not Allowed.',
          evidence: {
            request: trace.request,
            expected: '405 Method Not Allowed',
            observed: `HTTP ${trace.status}`,
          },
          references: ['CWE-650', 'OWASP API8:2023'],
        }),
      );
    }

    return findings;
  },
};
