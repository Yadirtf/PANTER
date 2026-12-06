import type { Finding, Probe, ProbeContext } from '../core/types';
import { Severity } from '../core/types';
import { finding } from './helpers';

/** Abre un WebSocket y resuelve cómo terminó el handshake, con timeout. */
function probeSocket(
  url: string,
  protocols: string[] | undefined,
  timeoutMs: number,
): Promise<'open' | 'rejected'> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (r: 'open' | 'rejected') => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
    let ws: WebSocket;
    try {
      ws = protocols ? new WebSocket(url, protocols) : new WebSocket(url);
    } catch {
      done('rejected');
      return;
    }
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        /* noop */
      }
      done('rejected');
    }, timeoutMs);
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* noop */
      }
      done('open');
    });
    ws.addEventListener('error', () => {
      clearTimeout(timer);
      done('rejected');
    });
    ws.addEventListener('close', () => {
      clearTimeout(timer);
      done('rejected');
    });
  });
}

/**
 * El WebSocket de rastreo (`/ws/driver`) solo debe abrirse con un access token válido en modo
 * driver. Sin token y con un token basura el handshake debe fallar. Si abre, cualquiera podría
 * inyectar posiciones de conductores (suplantación) → crítico.
 */
export const websocketAuthProbe: Probe = {
  id: 'websocket-auth',
  title: 'El WebSocket de rastreo exige token válido',
  category: 'Autenticación en tiempo real',
  async run(ctx: ProbeContext): Promise<Finding[]> {
    if (!ctx.target.realtimeWsUrl) {
      return [
        finding(
          this.id,
          Severity.INFO,
          'Sin URL WebSocket de realtime: probe omitido',
          'Pasa --realtime-ws <wss://...> para comprobar /ws/driver.',
        ),
      ];
    }
    if (typeof WebSocket === 'undefined') {
      return [
        finding(
          this.id,
          Severity.INFO,
          'WebSocket no disponible en este runtime',
          'Ejecuta el agente con Node 22+ (WebSocket global) para esta prueba.',
        ),
      ];
    }

    const base = ctx.target.realtimeWsUrl.replace(/\/$/, '');
    const findings: Finding[] = [];

    const noToken = await probeSocket(`${base}/ws/driver`, undefined, ctx.timeoutMs);
    if (noToken === 'open') {
      findings.push(
        finding(
          this.id,
          Severity.CRITICAL,
          'WebSocket /ws/driver abierto sin token',
          'El handshake se completó sin Authorization ni subprotocolo bearer.',
          {
            evidence: 'WS /ws/driver sin token → abierto',
            remediation:
              'Verificar el JWT antes de enrutar al DriverTracker; cerrar si falta o es inválido.',
          },
        ),
      );
    }

    const garbage = await probeSocket(
      `${base}/ws/driver`,
      ['panter.tracking.v1', 'bearer.no.es.un.jwt'],
      ctx.timeoutMs,
    );
    if (garbage === 'open') {
      findings.push(
        finding(
          this.id,
          Severity.CRITICAL,
          'WebSocket /ws/driver abierto con token basura',
          'El handshake se completó con un token no verificable.',
          {
            evidence: 'WS /ws/driver con bearer.no.es.un.jwt → abierto',
            remediation: 'Rechazar tokens cuya firma no se verifique con el JWKS.',
          },
        ),
      );
    }
    return findings;
  },
};
