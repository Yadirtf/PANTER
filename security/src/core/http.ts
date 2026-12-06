/**
 * Cliente HTTP de los escáneres. Envuelve `fetch` con salvaguardas (timeout, pausa entre
 * peticiones, cabeceras del agente) y devuelve una respuesta ya leída y fácil de inspeccionar.
 * Es inyectable (`fetchImpl`) para poder probar los escáneres contra servidores de prueba.
 */
import type { Target } from './target';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ProbeRequest {
  /** Método HTTP. Por defecto GET. */
  method?: string;
  /** Ruta relativa al objetivo (p. ej. `/health`). */
  path: string;
  headers?: Record<string, string>;
  body?: string;
  /** Si true, adjunta el access token del objetivo (si existe) como Bearer. */
  authenticated?: boolean;
}

/** Respuesta ya consumida: cuerpo como texto y cabeceras en minúsculas. */
export interface ProbeResponse {
  readonly status: number;
  readonly ok: boolean;
  /** Cabeceras con el nombre en minúsculas (acceso insensible a mayúsculas). */
  readonly headers: Headers;
  readonly bodyText: string;
  /** Descripción corta `MÉTODO /ruta` para la evidencia (sin el host). */
  readonly request: string;
  /** Error de red o timeout, si la petición no llegó a completarse. */
  readonly networkError?: string;
}

export interface HttpProbeOptions {
  fetchImpl?: FetchLike;
  /** Timeout por petición en ms (por defecto 10 s). */
  timeoutMs?: number;
  /** Pausa mínima entre peticiones en ms, para no saturar el objetivo (por defecto 50 ms). */
  minDelayMs?: number;
  /** Reloj y sleep inyectables para pruebas. */
  sleep?: (ms: number) => Promise<void>;
}

const USER_AGENT = 'panter-security-agent';

/** Realiza peticiones HTTP al objetivo con salvaguardas. No lanza ante errores de red. */
export class HttpProbe {
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly minDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private lastRequestAt = 0;

  constructor(
    private readonly target: Target,
    options: HttpProbeOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.minDelayMs = options.minDelayMs ?? 50;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async send(req: ProbeRequest): Promise<ProbeResponse> {
    await this.throttle();
    const method = (req.method ?? 'GET').toUpperCase();
    const label = `${method} ${req.path}`;
    const headers: Record<string, string> = {
      'user-agent': USER_AGENT,
      ...req.headers,
    };
    if (req.authenticated && this.target.accessToken) {
      headers['authorization'] = `Bearer ${this.target.accessToken}`;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(`${this.target.baseUrl}${req.path}`, {
        method,
        headers,
        body: req.body,
        redirect: 'manual',
        signal: controller.signal,
      });
      const bodyText = await res.text().catch(() => '');
      return {
        status: res.status,
        ok: res.ok,
        headers: res.headers,
        bodyText,
        request: label,
      };
    } catch (error) {
      return {
        status: 0,
        ok: false,
        headers: new Headers(),
        bodyText: '',
        request: label,
        networkError: error instanceof Error ? error.message : String(error),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Espera `minDelayMs` desde la petición anterior. */
  private async throttle(): Promise<void> {
    const now = Date.now();
    const wait = this.minDelayMs - (now - this.lastRequestAt);
    if (wait > 0) await this.sleep(wait);
    this.lastRequestAt = Date.now();
  }
}
