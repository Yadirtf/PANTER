/**
 * Escáner de cabeceras de seguridad (OWASP API8:2023 Security Misconfiguration). Comprueba que
 * las respuestas traigan las cabeceras que endurecen el navegador y evitan sniffing/clickjacking.
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ProbeResponse } from '../core/http';
import type { ScanContext, Scanner } from '../core/scanner';

interface HeaderCheck {
  readonly header: string;
  /** Validador del valor; si falta la cabecera, `value` es null. */
  readonly ok: (value: string | null) => boolean;
  readonly severity: Severity;
  readonly expected: string;
  readonly remediation: string;
}

const CHECKS: readonly HeaderCheck[] = [
  {
    header: 'x-content-type-options',
    ok: (v) => v?.toLowerCase() === 'nosniff',
    severity: Severity.LOW,
    expected: 'X-Content-Type-Options: nosniff',
    remediation:
      'Añade un middleware global que ponga `X-Content-Type-Options: nosniff` para que el ' +
      'navegador no infiera el tipo de contenido.',
  },
  {
    header: 'x-frame-options',
    ok: (v) => v != null && /^(deny|sameorigin)$/i.test(v.trim()),
    severity: Severity.MEDIUM,
    expected: 'X-Frame-Options: DENY (o una CSP con frame-ancestors)',
    remediation:
      "Añade `X-Frame-Options: DENY` (o `Content-Security-Policy: frame-ancestors 'none'`) " +
      'para evitar clickjacking enmarcando la página.',
  },
  {
    header: 'referrer-policy',
    ok: (v) => v != null && v.trim().length > 0,
    severity: Severity.LOW,
    expected: 'Referrer-Policy presente (p. ej. no-referrer o strict-origin-when-cross-origin)',
    remediation:
      'Añade `Referrer-Policy` para no filtrar la URL completa (que puede llevar tokens) a ' +
      'terceros en el encabezado Referer.',
  },
];

/** Las respuestas HTML/web además deberían llevar HSTS; en una API JSON es opcional. */
const HSTS_CHECK: HeaderCheck = {
  header: 'strict-transport-security',
  ok: (v) => v != null && /max-age=\d+/i.test(v),
  severity: Severity.LOW,
  expected: 'Strict-Transport-Security con max-age',
  remediation:
    'En respuestas servidas por HTTPS, añade `Strict-Transport-Security: max-age=31536000; ' +
    'includeSubDomains` para forzar HTTPS en el navegador.',
};

export const securityHeadersScanner: Scanner = {
  name: 'security-headers',
  description: 'Cabeceras de seguridad ausentes o mal configuradas',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    // Una ruta pública y estable basta para medir las cabeceras base del servicio.
    const res = await ctx.http.send({ method: 'GET', path: '/health' });
    if (res.networkError) return [];

    const checks = [...CHECKS];
    if (ctx.target.origin.startsWith('https://')) checks.push(HSTS_CHECK);

    const findings: Finding[] = [];
    for (const check of checks) {
      const value = res.headers.get(check.header);
      if (check.ok(value)) continue;
      findings.push(
        makeFinding({
          id: `missing-security-header-${check.header}`,
          scanner: this.name,
          severity: check.severity,
          title: `Falta o es inválida la cabecera ${check.header}`,
          description: `La respuesta no trae una cabecera ${check.header} válida.`,
          remediation: check.remediation,
          evidence: {
            request: res.request,
            expected: check.expected,
            observed: value === null ? '(cabecera ausente)' : `${check.header}: ${value}`,
          },
          references: ['OWASP API8:2023', 'OWASP Secure Headers Project'],
        }),
      );
    }

    findings.push(...serverTokenFindings(this.name, res));
    return findings;
  },
};

/** Cabeceras que revelan el software del servidor (fingerprinting). */
function serverTokenFindings(scanner: string, res: ProbeResponse): Finding[] {
  const findings: Finding[] = [];
  for (const header of ['x-powered-by', 'server'] as const) {
    const value = res.headers.get(header);
    // `Server: cloudflare` es inevitable y no revela nada útil; se ignora.
    if (!value || /^cloudflare$/i.test(value.trim())) continue;
    findings.push(
      makeFinding({
        id: `server-fingerprint-${header}`,
        scanner,
        severity: Severity.INFO,
        title: `La cabecera ${header} revela el software del servidor`,
        description: `La respuesta expone \`${header}: ${value}\`, útil para un atacante al perfilar.`,
        remediation: `Elimina la cabecera ${header} de las respuestas.`,
        evidence: {
          request: res.request,
          expected: `Sin cabecera ${header}`,
          observed: `${header}: ${value}`,
        },
        references: ['OWASP API8:2023'],
      }),
    );
  }
  return findings;
}
