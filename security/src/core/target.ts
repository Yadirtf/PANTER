/**
 * Objetivo del escaneo y sus salvaguardas. El agente es ofensivo (envía payloads), así que solo
 * puede apuntar a infraestructura de PANTER y nunca a servicios de terceros.
 */

/** Error de configuración o de salvaguarda (host no autorizado, etc.). */
export class TargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TargetError';
  }
}

/**
 * Hosts permitidos por defecto: desarrollo local y los Workers de PANTER. Cualquier otro host
 * debe autorizarse explícitamente con `allowHosts` (bandera `--allow-host`), para no atacar por
 * error un dominio ajeno.
 */
export const DEFAULT_ALLOWED_HOST_PATTERNS: readonly RegExp[] = [
  /^localhost$/i,
  /^127\.0\.0\.1$/,
  /^\[::1\]$/,
  /^0\.0\.0\.0$/,
  // panter-api-staging.panter.workers.dev, panter-web.panter.workers.dev, etc.
  /^[a-z0-9-]+\.panter\.workers\.dev$/i,
];

export interface TargetOptions {
  /** URL base del objetivo (p. ej. `https://panter-api-staging.panter.workers.dev`). */
  readonly baseUrl: string;
  /**
   * Hosts extra autorizados, además de los de PANTER. Cada entrada es un host exacto
   * (p. ej. `api.midominio.com`).
   */
  readonly allowHosts?: readonly string[];
  /**
   * Modo seguro (por defecto true): evita acciones con efectos secundarios reales, como enviar
   * correos OTP de verdad o inundar con peticiones para medir el rate limiting.
   */
  readonly safeMode?: boolean;
  /** Access token válido para probar rutas autenticadas (opcional). */
  readonly accessToken?: string;
}

/** Objetivo ya validado: host autorizado y URL normalizada. */
export class Target {
  readonly baseUrl: string;
  readonly origin: string;
  readonly host: string;
  readonly safeMode: boolean;
  readonly accessToken?: string;

  private constructor(options: Required<Omit<TargetOptions, 'allowHosts'>> & { url: URL }) {
    this.origin = options.url.origin;
    this.host = options.url.host;
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.safeMode = options.safeMode;
    this.accessToken = options.accessToken || undefined;
  }

  /** Valida la URL y la autorización del host; lanza `TargetError` si no procede. */
  static create(options: TargetOptions): Target {
    let url: URL;
    try {
      url = new URL(options.baseUrl);
    } catch {
      throw new TargetError(`URL de objetivo inválida: ${options.baseUrl}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new TargetError(`Protocolo no soportado: ${url.protocol} (usa http o https)`);
    }
    if (!isHostAllowed(url.hostname, options.allowHosts)) {
      throw new TargetError(
        `El host "${url.hostname}" no está autorizado. El agente solo ataca infraestructura de ` +
          `PANTER (localhost o *.panter.workers.dev). Autoriza otros con --allow-host.`,
      );
    }
    return new Target({
      url,
      baseUrl: options.baseUrl,
      safeMode: options.safeMode ?? true,
      accessToken: options.accessToken ?? '',
    });
  }
}

/** true si el host está en los patrones por defecto o en la lista extra autorizada. */
export function isHostAllowed(hostname: string, allowHosts: readonly string[] = []): boolean {
  if (DEFAULT_ALLOWED_HOST_PATTERNS.some((pattern) => pattern.test(hostname))) return true;
  return allowHosts.map((h) => h.trim().toLowerCase()).includes(hostname.toLowerCase());
}
