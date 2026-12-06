import type { Finding, Probe } from '../core/types';
import { Severity } from '../core/types';
import { finding } from './helpers';

/** (token de rol insuficiente, endpoint que no le corresponde) → debe dar 403. */
const CASES = [
  { role: 'passenger' as const, path: '/admin/users', why: 'un pasajero no es ADMIN' },
  {
    role: 'passenger' as const,
    path: '/drivers/nearby?at=1.0295,-76.6165',
    why: 'un pasajero no es DISPATCHER/ADMIN',
  },
  { role: 'driver' as const, path: '/admin/users', why: 'un conductor no es ADMIN' },
];

/**
 * Autorización por rol: con un token válido pero de rol insuficiente, los endpoints de personal
 * deben responder 403, no 200. Requiere tokens reales (--passenger-token, --driver-token); si no
 * se dan, se omite con un aviso informativo.
 */
export const authzMatrixProbe: Probe = {
  id: 'authz-matrix',
  title: 'Autorización por rol (RBAC) correcta',
  category: 'Autorización',
  async run(ctx): Promise<Finding[]> {
    const tokens = ctx.target.tokens ?? {};
    if (!tokens.passenger && !tokens.driver) {
      return [
        finding(
          this.id,
          Severity.INFO,
          'Sin tokens de prueba: RBAC no verificado',
          'Pasa --passenger-token y/o --driver-token (eco del OTP en staging) para probar los 403.',
        ),
      ];
    }
    const findings: Finding[] = [];
    for (const c of CASES) {
      const token = tokens[c.role];
      if (!token) continue;
      const res = await ctx.http.request(`${ctx.target.apiBaseUrl}${c.path}`, {
        headers: { Authorization: `Bearer ${token}` },
        timeoutMs: ctx.timeoutMs,
      });
      if (res.status === 403) continue;
      if (res.status === 401) {
        findings.push(
          finding(
            this.id,
            Severity.INFO,
            `Token ${c.role} no aceptado en ${c.path}`,
            `Respondió 401: ¿el token venció? No se pudo evaluar el 403.`,
            { evidence: `GET ${c.path} (${c.role}) → 401` },
          ),
        );
        continue;
      }
      findings.push(
        finding(
          this.id,
          res.status === 200 ? Severity.CRITICAL : Severity.HIGH,
          `Acceso indebido: ${c.role} entró a ${c.path}`,
          `Se esperaba 403 (${c.why}); respondió ${res.status}.`,
          {
            evidence: `GET ${c.path} (${c.role}) → ${res.status}`,
            remediation: 'Añadir requireRole()/requireMode() a la ruta.',
          },
        ),
      );
    }
    return findings;
  },
};
