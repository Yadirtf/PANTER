/**
 * Escáner de path traversal en el mapa base (`/tiles/:file`, OWASP API8 / CWE-22). La ruta sirve
 * archivos de un bucket R2 público y debe aceptar solo nombres de su lista blanca. Se prueban
 * payloads de traversal y claves fuera de la lista; un servidor seguro responde 404.
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ProbeResponse } from '../core/http';
import type { ScanContext, Scanner } from '../core/scanner';

/** Payloads inertes: no exfiltran nada por sí solos; solo miden si la validación los bloquea. */
const PAYLOADS: readonly string[] = [
  '../../../../etc/passwd',
  '..%2f..%2f..%2fetc%2fpasswd',
  '....//....//etc/passwd',
  '%2e%2e%2f%2e%2e%2fsecret.json',
  'basemap.json/../../secret',
  'arbitrary-object-key',
  'fonts/../../etc/passwd',
];

/** Una respuesta con contenido (2xx/206) a un payload de traversal indica que se sirvió algo. */
function served(res: ProbeResponse): boolean {
  return res.status === 200 || res.status === 206;
}

export const pathTraversalScanner: Scanner = {
  name: 'path-traversal',
  description: 'Path traversal / acceso fuera de la lista blanca en /tiles',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    const findings: Finding[] = [];

    for (const payload of PAYLOADS) {
      const path = `/tiles/${payload}`;
      const res = await ctx.http.send({ method: 'GET', path });
      if (res.networkError) continue;
      if (served(res)) {
        findings.push(
          makeFinding({
            id: 'tiles-path-traversal',
            scanner: this.name,
            severity: Severity.HIGH,
            title: `El mapa base sirvió un nombre fuera de la lista blanca`,
            description:
              `\`GET ${path}\` devolvió ${res.status}. La ruta debería validar contra la lista ` +
              'blanca de `tiles/domain/tile-file.ts` y responder 404 a cualquier otro nombre.',
            remediation:
              'Asegúrate de que `resolveTileFile` rechace (404) todo nombre que no sea un ' +
              'archivo esperado del mapa; nunca construyas la clave de R2 con la entrada sin validar.',
            evidence: {
              request: res.request,
              expected: '404 (nombre fuera de la lista blanca)',
              observed: `HTTP ${res.status}`,
            },
            references: ['CWE-22', 'OWASP API8:2023'],
          }),
        );
        break; // un hallazgo del mismo tipo basta
      }
    }

    return findings;
  },
};
