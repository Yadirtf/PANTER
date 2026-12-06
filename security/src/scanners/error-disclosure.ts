/**
 * Escáner de fuga de información en errores (OWASP API8 / CWE-209). Fuerza respuestas de error
 * (cuerpo JSON mal formado, tipos inválidos) y comprueba que la API no devuelva trazas de pila,
 * rutas del sistema de archivos ni valores que parezcan secretos.
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ScanContext, Scanner } from '../core/scanner';

/** Señales de que un error interno se filtró al cliente. */
const LEAK_SIGNATURES: readonly { re: RegExp; label: string }[] = [
  { re: /\n\s+at\s+.+\(.+:\d+:\d+\)/, label: 'traza de pila (stack trace)' },
  { re: /\/(home|usr|var|root|opt)\/[\w./-]+/, label: 'ruta del sistema de archivos' },
  { re: /[A-Za-z0-9+/]{40,}={0,2}/, label: 'cadena larga tipo secreto/base64' },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, label: 'llave privada' },
  { re: /postgres(?:ql)?:\/\/[^\s"]+/i, label: 'cadena de conexión' },
];

export const errorDisclosureScanner: Scanner = {
  name: 'error-disclosure',
  description: 'Trazas de pila o secretos filtrados en respuestas de error',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    const findings: Finding[] = [];

    const probes = [
      // JSON mal formado a un endpoint que espera cuerpo.
      {
        req: {
          method: 'POST',
          path: '/auth/otp/verify',
          headers: { 'content-type': 'application/json' },
          body: '{ not-json ',
        },
        label: 'JSON mal formado',
      },
      // Tipos inválidos.
      {
        req: {
          method: 'POST',
          path: '/auth/otp/request',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: { nested: ['x'] } }),
        },
        label: 'tipo inválido',
      },
      // Ruta inexistente (not found handler).
      { req: { method: 'GET', path: '/..%2f..%2fadmin' }, label: 'ruta inexistente' },
    ] as const;

    for (const probe of probes) {
      const res = await ctx.http.send(probe.req);
      if (res.networkError) continue;
      const hit = LEAK_SIGNATURES.find(({ re }) => re.test(res.bodyText));
      if (hit) {
        findings.push(
          makeFinding({
            id: 'error-information-disclosure',
            scanner: this.name,
            severity: Severity.MEDIUM,
            title: `La respuesta de error filtra ${hit.label}`,
            description:
              `Una petición inválida (${probe.label}) devolvió una respuesta que contiene ${hit.label}. ` +
              'Los errores deberían ser genéricos y no revelar detalles internos.',
            remediation:
              'Usa el manejador de errores uniforme (`shared/http/errors.ts`): responde ' +
              '`{ error: { code, message } }` sin pila ni valores internos; registra el detalle solo ' +
              'en los logs del servidor.',
            evidence: {
              request: `${res.request} (${probe.label})`,
              expected: 'Error genérico sin detalles internos',
              observed: snippet(res.bodyText, hit.re),
            },
            references: ['CWE-209', 'OWASP API8:2023'],
          }),
        );
        break;
      }
    }

    return findings;
  },
};

/** Fragmento del cuerpo alrededor de la coincidencia, acotado para no volcar secretos enteros. */
function snippet(body: string, re: RegExp): string {
  const match = re.exec(body);
  if (!match) return body.slice(0, 120);
  const start = Math.max(0, match.index - 20);
  return `…${body.slice(start, start + 100).replace(/\s+/g, ' ')}…`;
}
