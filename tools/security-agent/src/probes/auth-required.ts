import type { Probe } from '../core/types';
import { Severity } from '../core/types';
import { finding } from './helpers';

/** Endpoints que DEBEN exigir autenticación. Solo lecturas; no muta nada. */
const PROTECTED_GET = [
  '/me',
  '/drivers/nearby?at=1.0295,-76.6165',
  '/admin/users',
  '/routes?origin=1.0295,-76.6165&destination=1.03,-76.61',
];

/**
 * Comprueba que los endpoints protegidos rechazan la petición sin token. Un 200 (o un 500)
 * significaría que el endpoint es accesible sin autenticar: fuga de datos o error que revela
 * que la ruta corrió sin pasar por `requireAuth`.
 */
export const authRequiredProbe: Probe = {
  id: 'auth-required',
  title: 'Los endpoints protegidos exigen token',
  category: 'Autenticación',
  async run(ctx) {
    const findings = [];
    for (const path of PROTECTED_GET) {
      const res = await ctx.http.request(`${ctx.target.apiBaseUrl}${path}`, {
        timeoutMs: ctx.timeoutMs,
      });
      if (res.status === 401 || res.status === 403) continue;
      findings.push(
        finding(
          this.id,
          res.status === 200 ? Severity.CRITICAL : Severity.HIGH,
          `Endpoint accesible sin token: ${path}`,
          `Sin cabecera Authorization se esperaba 401; respondió ${res.status}.`,
          {
            evidence: `GET ${path} → ${res.status}`,
            remediation:
              'Montar la ruta detrás de requireAuth() (y requireRole/requireMode si aplica).',
          },
        ),
      );
    }
    return findings;
  },
};
