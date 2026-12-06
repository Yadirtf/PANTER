/**
 * Escáner de rate limiting (OWASP API4:2023 Unrestricted Resource Consumption). Comprueba que un
 * endpoint sensible aplique límite de frecuencia enviando una ráfaga acotada de peticiones
 * inválidas y observando si aparece un 429.
 *
 * Es activo (envía varias peticiones), así que SOLO corre cuando el modo seguro está desactivado
 * (`--unsafe`). Usa `/auth/refresh` con tokens basura: no envía correos ni afecta cuentas reales.
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ScanContext, Scanner } from '../core/scanner';

/** Tope de peticiones de la ráfaga: suficiente para ver un 429 sin ser un ataque de verdad. */
const BURST = 15;

export const rateLimitScanner: Scanner = {
  name: 'rate-limit',
  description: 'Ausencia de rate limiting en endpoints sensibles (prueba activa)',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    if (ctx.target.safeMode) {
      ctx.log('  (omitido en modo seguro; usa --unsafe para la prueba activa de rate limiting)');
      return [];
    }

    let sawRateLimit = false;
    let lastStatus = 0;
    for (let i = 0; i < BURST; i += 1) {
      const res = await ctx.http.send({
        method: 'POST',
        path: '/auth/refresh',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: `invalid-${i}-${'a'.repeat(32)}` }),
      });
      if (res.networkError) break;
      lastStatus = res.status;
      if (res.status === 429) {
        sawRateLimit = true;
        break;
      }
    }

    if (sawRateLimit) return [];

    return [
      makeFinding({
        id: 'no-rate-limit-observed',
        scanner: this.name,
        severity: Severity.MEDIUM,
        title: 'No se observó rate limiting en /auth/refresh',
        description:
          `Tras ${BURST} intentos seguidos con tokens inválidos no apareció un 429. Sin límite de ` +
          'frecuencia, los endpoints de autenticación quedan expuestos a fuerza bruta.',
        remediation:
          'Aplica rate limiting por IP/identificador en los endpoints de autenticación (KV con ' +
          'ventana deslizante, como ya se hace con OTP) y responde 429 con Retry-After.',
        evidence: {
          request: `POST /auth/refresh ×${BURST}`,
          expected: 'Un 429 TOO_MANY_REQUESTS dentro de la ráfaga',
          observed: `Sin 429 (último estado HTTP ${lastStatus})`,
        },
        references: ['OWASP API4:2023', 'CWE-307'],
      }),
    ];
  },
};
