/**
 * Contrato de un escáner. Cada escáner cubre una clase de vulnerabilidad (OWASP) y vive en su
 * propio archivo bajo `scanners/`. Recibe un contexto con el cliente HTTP y el objetivo, y
 * devuelve los hallazgos que encontró. No decide severidades globales ni formatea reportes: solo
 * sondea y describe.
 */
import type { Finding } from './finding';
import type { HttpProbe } from './http';
import type { Target } from './target';
import type { ApiEndpoint } from '../endpoints';

/**
 * Acceso opcional al Worker de tiempo real (panter-realtime), presente solo cuando se pasa
 * `--realtime <url>`. Lo usa el escáner de rastreo (HU-501) para atacar el endpoint interno y el
 * WebSocket del conductor, que viven en otro host distinto del de la API.
 */
export interface RealtimeAccess {
  /** Cliente HTTP apuntando al Worker realtime. */
  readonly http: HttpProbe;
  /** URL WebSocket base (ws:// o wss://) del Worker realtime. */
  readonly wsUrl: string;
  /**
   * Abre un WebSocket y resuelve cómo terminó el handshake. Inyectable para pruebas; en
   * producción usa el `WebSocket` global de Node 22+.
   */
  readonly openSocket: (url: string, protocols?: string[]) => Promise<'open' | 'rejected'>;
}

export interface ScanContext {
  readonly target: Target;
  readonly http: HttpProbe;
  /** Mapa declarativo de endpoints conocidos de la API de PANTER. */
  readonly endpoints: readonly ApiEndpoint[];
  /** Acceso al Worker de tiempo real, si se configuró (`--realtime`). */
  readonly realtime?: RealtimeAccess;
  /** Registra un mensaje de progreso (lo consume el CLI; en pruebas se ignora). */
  readonly log: (message: string) => void;
}

export interface Scanner {
  /** Identificador estable (kebab-case), p. ej. `security-headers`. */
  readonly name: string;
  /** Descripción corta de qué clase de vulnerabilidad cubre. */
  readonly description: string;
  /** Ejecuta el escaneo y devuelve los hallazgos (vacío si no encontró nada). */
  scan(ctx: ScanContext): Promise<Finding[]>;
}
