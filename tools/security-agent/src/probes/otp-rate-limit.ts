import type { Probe } from '../core/types';
import { Severity } from '../core/types';
import { finding } from './helpers';

/**
 * Prueba ACTIVA (envía correos reales): pide OTP varias veces para el mismo correo y espera que,
 * pasado el límite (3 cada 15 min, HU-101), el servidor responda 429 OTP_RATE_LIMITED. Sin límite,
 * un atacante podría agotar el envío de correos o forzar códigos. Se ejecuta solo con
 * --otp-probe-email, para no enviar correos sin querer.
 */
export const otpRateLimitProbe: Probe = {
  id: 'otp-rate-limit',
  title: 'El OTP aplica límite de frecuencia',
  category: 'Abuso / fuerza bruta',
  async run(ctx) {
    const email = ctx.target.otpProbeEmail;
    if (!email) {
      return [
        finding(
          this.id,
          Severity.INFO,
          'Prueba activa de OTP omitida',
          'Pasa --otp-probe-email <correo> para probar el límite (ENVÍA correos reales).',
        ),
      ];
    }
    const url = `${ctx.target.apiBaseUrl}/auth/otp/request`;
    let limited = false;
    let lastStatus = 0;
    for (let i = 0; i < 6 && !limited; i++) {
      const res = await ctx.http.request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
        timeoutMs: ctx.timeoutMs,
      });
      lastStatus = res.status;
      if (res.status === 429) limited = true;
    }
    if (limited) return [];
    return [
      finding(
        this.id,
        Severity.HIGH,
        'El OTP no aplicó límite tras varias peticiones',
        `Tras 6 solicitudes seguidas no hubo 429 (último estado ${lastStatus}).`,
        {
          evidence: `6× POST /auth/otp/request → sin 429`,
          remediation:
            'Limitar a 3 códigos por correo cada 15 min y responder 429 OTP_RATE_LIMITED.',
        },
      ),
    ];
  },
};
