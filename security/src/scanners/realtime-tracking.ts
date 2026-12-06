/**
 * Escáner del rastreo en vivo (HU-501, panter-realtime). Ataca las dos superficies nuevas del
 * Worker de tiempo real, que viven en un host distinto del de la API y solo se prueban si se pasó
 * `--realtime <url>`:
 *
 * 1. `GET /internal/drivers/nearby` SIN la cabecera `X-Internal-Key`: debe responder 401 (clave
 *    configurada) o 503 (sin configurar). Un 200 expondría la ubicación en vivo de los conductores.
 * 2. `GET /ws/driver` como WebSocket SIN token y con un token basura: el handshake debe fallar. Si
 *    abre, cualquiera podría inyectar posiciones y suplantar a un conductor.
 *
 * OWASP API1/API2:2023 (autorización y autenticación rotas) y API8 (exposición de endpoints
 * internos).
 */
import { makeFinding, Severity, type Finding } from '../core/finding';
import type { ScanContext, Scanner } from '../core/scanner';

const ACCEPTED_INTERNAL = new Set([401, 503]);

export const realtimeTrackingScanner: Scanner = {
  name: 'realtime-tracking',
  description: 'Rastreo en vivo: endpoint interno sin clave y WebSocket sin token (HU-501)',

  async scan(ctx: ScanContext): Promise<Finding[]> {
    const realtime = ctx.realtime;
    if (!realtime) {
      ctx.log('  (omitido: pasa --realtime <url> para probar panter-realtime)');
      return [];
    }
    const findings: Finding[] = [];

    // 1) Endpoint interno sin clave.
    const internal = await realtime.http.send({
      method: 'GET',
      path: '/internal/drivers/nearby?lat=1.0295&lng=-76.6165',
    });
    if (!internal.networkError && !ACCEPTED_INTERNAL.has(internal.status)) {
      findings.push(
        makeFinding({
          id: 'realtime-internal-exposed',
          scanner: this.name,
          severity:
            internal.status >= 200 && internal.status < 300 ? Severity.CRITICAL : Severity.HIGH,
          title: 'Endpoint interno de realtime accesible sin clave',
          description:
            'La consulta interna de conductores cercanos (`/internal/drivers/nearby`) respondió sin la ' +
            'cabecera `X-Internal-Key`. Debe ser alcanzable solo por panter-api (Service Binding).',
          remediation:
            'Exigir `X-Internal-Key` con comparación en tiempo constante; responder 401 si falta o no ' +
            'coincide y 503 si no está configurada.',
          evidence: {
            request: 'GET /internal/drivers/nearby (sin X-Internal-Key)',
            expected: '401 UNAUTHENTICATED o 503 TRACKING_UNAVAILABLE',
            observed: `HTTP ${internal.status}`,
          },
          references: ['OWASP API8:2023', 'CWE-306'],
        }),
      );
    }

    // 2) WebSocket del conductor sin token y con token basura.
    const base = realtime.wsUrl.replace(/\/+$/, '');
    const attempts: { name: string; protocols?: string[] }[] = [
      { name: 'sin token' },
      { name: 'token basura', protocols: ['panter.tracking.v1', 'bearer.no.es.un.jwt'] },
    ];
    for (const attempt of attempts) {
      const outcome = await realtime.openSocket(`${base}/ws/driver`, attempt.protocols);
      if (outcome === 'open') {
        findings.push(
          makeFinding({
            id: 'realtime-ws-unauthenticated',
            scanner: this.name,
            severity: Severity.CRITICAL,
            title: `WebSocket /ws/driver abierto (${attempt.name})`,
            description:
              'El handshake del WebSocket de rastreo se completó sin un access token válido en modo ' +
              'conductor. Un atacante podría inyectar posiciones y suplantar a un conductor.',
            remediation:
              'Verificar el JWT (RS256, modo driver) antes de aceptar el WebSocket y cerrar la conexión ' +
              'si falta o es inválido.',
            evidence: {
              request: `WS /ws/driver (${attempt.name})`,
              expected: 'Handshake rechazado (401/403)',
              observed: 'WebSocket abierto',
            },
            references: ['OWASP API2:2023', 'CWE-306'],
          }),
        );
        break; // un hallazgo basta
      }
    }

    return findings;
  },
};
