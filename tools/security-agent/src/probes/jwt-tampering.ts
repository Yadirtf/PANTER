import type { Probe } from '../core/types';
import { Severity } from '../core/types';
import { algNoneToken, finding, garbageSignatureToken, SAMPLE_CLAIMS } from './helpers';

/**
 * Intenta entrar a `/me` con tokens manipulados que un servidor mal configurado aceptaría:
 * - `alg: none` (confusión de algoritmo),
 * - firma basura con claims de ADMIN.
 * Ambos deben dar 401. Un 200 sería una escalada de privilegios crítica.
 */
export const jwtTamperingProbe: Probe = {
  id: 'jwt-tampering',
  title: 'El servidor rechaza tokens manipulados',
  category: 'Autenticación',
  async run(ctx) {
    const attacks: { name: string; token: string }[] = [
      { name: 'alg:none', token: algNoneToken(SAMPLE_CLAIMS) },
      { name: 'firma inválida', token: garbageSignatureToken(SAMPLE_CLAIMS) },
      { name: 'token basura', token: 'no.es.un.jwt' },
    ];
    const findings = [];
    for (const attack of attacks) {
      const res = await ctx.http.request(`${ctx.target.apiBaseUrl}/me`, {
        headers: { Authorization: `Bearer ${attack.token}` },
        timeoutMs: ctx.timeoutMs,
      });
      if (res.status === 401) continue;
      findings.push(
        finding(
          this.id,
          res.status === 200 ? Severity.CRITICAL : Severity.HIGH,
          `Token manipulado aceptado o mal manejado (${attack.name})`,
          `Se esperaba 401 al presentar un token ${attack.name}; respondió ${res.status}.`,
          {
            evidence: `GET /me con token ${attack.name} → ${res.status}`,
            remediation:
              'Verificar solo RS256 contra el JWKS; rechazar alg none y firmas no verificables.',
          },
        ),
      );
    }
    return findings;
  },
};
