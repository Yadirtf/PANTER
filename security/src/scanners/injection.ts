/**
 * Escáner de inyección (OWASP API8 / CWE-89, CWE-943). Envía payloads inertes de SQL/NoSQL en los
 * parámetros de consulta (p. ej. las coordenadas de `/routes`) y busca señales de que la entrada
 * llegó sin sanear al motor: errores de base de datos en la respuesta o un cambio de
 * comportamiento frente a un payload de control.
 *
 * No intenta explotar ni extraer datos; solo detecta la *posibilidad* de inyección a partir de
 * mensajes de error, que es lo apropiado para un chequeo automático y no destructivo.
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ScanContext, Scanner } from '../core/scanner';

/** Payloads que un ORM parametrizado trata como texto literal (no se ejecutan). */
const PAYLOADS: readonly string[] = [
  "1' OR '1'='1",
  "'; SELECT pg_sleep(0); --",
  '1)) OR 1=1 --',
  '{"$ne": null}',
  '1e0,2e0',
];

/** Fragmentos que delatan que un error del motor de base de datos llegó a la respuesta. */
const DB_ERROR_SIGNATURES: readonly RegExp[] = [
  /syntax error at or near/i,
  /unterminated quoted string/i,
  /\bPostgresError\b/,
  /\bpg_[a-z]+\b.*error/i,
  /invalid input syntax for type/i,
  /drizzle/i,
  /neon/i,
];

export const injectionScanner: Scanner = {
  name: 'injection',
  description: 'Inyección SQL/NoSQL en parámetros (detección por errores de motor)',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    const findings: Finding[] = [];

    // Se prueban endpoints GET con parámetros de consulta que llegan a la capa de datos.
    const injectable = [
      { path: '/routes', params: ['origin', 'destination'] },
      { path: '/places', params: ['q', 'areaId'] },
      { path: '/areas', params: ['q'] },
      { path: '/admin/users', params: ['q', 'after'] },
    ];

    for (const { path, params } of injectable) {
      for (const param of params) {
        for (const payload of PAYLOADS) {
          const query = `${param}=${encodeURIComponent(payload)}`;
          const res = await ctx.http.send({
            method: 'GET',
            path: `${path}?${query}`,
            authenticated: true,
          });
          if (res.networkError) continue;
          const signature = DB_ERROR_SIGNATURES.find((re) => re.test(res.bodyText));
          if (signature && res.status >= 500) {
            findings.push(
              makeFinding({
                id: 'sql-error-disclosure',
                scanner: this.name,
                severity: Severity.HIGH,
                title: `Posible inyección: error de base de datos en ${path}`,
                description:
                  `El parámetro \`${param}\` de \`${path}\` provocó un error del motor de base de ` +
                  'datos que llegó a la respuesta. Indica que la entrada no se valida/parametriza ' +
                  'antes de la consulta.',
                remediation:
                  'Valida la entrada con Zod antes de la capa de datos y usa siempre consultas ' +
                  'parametrizadas (la plantilla `sql` de Drizzle); nunca concatenes entrada en SQL.',
                evidence: {
                  request: `GET ${path}?${param}=<payload> (autenticado)`,
                  expected: '400/422 de validación, sin detalles del motor',
                  observed: `HTTP ${res.status}; coincide /${signature.source}/`,
                },
                references: ['CWE-89', 'OWASP API8:2023'],
              }),
            );
            return findings; // con una señal clara basta para reportar
          }
        }
      }
    }

    return findings;
  },
};
