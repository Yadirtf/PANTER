import type { Probe } from '../core/types';
import { Severity } from '../core/types';
import { finding } from './helpers';

/**
 * El endpoint interno de cercanía de panter-realtime (`/internal/drivers/nearby`) solo debe
 * responder con la clave compartida `X-Internal-Key`. Sin clave debe dar 401 (clave configurada)
 * o 503 (sin configurar). Un 200 expondría la ubicación en vivo de los conductores a cualquiera.
 */
export const internalEndpointProbe: Probe = {
  id: 'internal-endpoint',
  title: 'El endpoint interno de realtime exige clave',
  category: 'Exposición de servicios internos',
  async run(ctx) {
    if (!ctx.target.realtimeBaseUrl) {
      return [
        finding(
          this.id,
          Severity.INFO,
          'Sin URL de realtime: probe omitido',
          'Pasa --realtime <url> para comprobar el endpoint interno.',
        ),
      ];
    }
    const url = `${ctx.target.realtimeBaseUrl}/internal/drivers/nearby?lat=1.0295&lng=-76.6165`;
    const res = await ctx.http.request(url, { timeoutMs: ctx.timeoutMs });
    if (res.status === 401 || res.status === 503) return [];
    return [
      finding(
        this.id,
        res.status === 200 ? Severity.CRITICAL : Severity.HIGH,
        'Endpoint interno de realtime accesible sin clave',
        `Sin X-Internal-Key se esperaba 401/503; respondió ${res.status}.`,
        {
          evidence: `GET /internal/drivers/nearby → ${res.status}`,
          remediation:
            'Exigir X-Internal-Key con comparación en tiempo constante y responder 401 si falta o no coincide.',
        },
      ),
    ];
  },
};
