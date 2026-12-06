/**
 * Tipos del agente de seguridad de PANTER. El agente ATACA la API desplegada (de uno mismo) y
 * reporta vulnerabilidades para corregirlas de inmediato. Es defensivo: solo prueba endpoints
 * propios y nunca altera datos de forma destructiva.
 */

export const Severity = {
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
  INFO: 'info',
} as const;
export type Severity = (typeof Severity)[keyof typeof Severity];

/** Peso para ordenar y decidir el código de salida. */
export const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

export interface Finding {
  probeId: string;
  severity: Severity;
  title: string;
  /** Qué se observó y por qué es un problema. */
  detail: string;
  /** Evidencia reproducible (método, ruta, estado), sin secretos ni datos personales. */
  evidence?: string;
  /** Cómo corregirlo. */
  remediation?: string;
}

/** Objetivo del ataque: URLs base de los servicios desplegados (propios). */
export interface Target {
  /** URL base de panter-api, p. ej. https://panter-api-staging.workers.dev */
  apiBaseUrl: string;
  /** URL base de panter-realtime (HTTP), p. ej. https://panter-realtime-staging.workers.dev */
  realtimeBaseUrl?: string;
  /** URL WebSocket del rastreo, p. ej. wss://panter-realtime-staging.workers.dev */
  realtimeWsUrl?: string;
  /**
   * Tokens reales para las pruebas de autorización (opcional). En staging se obtienen con el eco
   * del OTP (OTP_DEV_ECHO). Sin ellos, los probes de autorización se omiten con un aviso.
   */
  tokens?: {
    passenger?: string;
    driver?: string;
    staff?: string;
  };
  /** Correo para la prueba activa de límite del OTP (opcional; envía correos reales). */
  otpProbeEmail?: string;
}

export interface ProbeContext {
  target: Target;
  http: HttpClient;
  /** Tiempo máximo por petición. */
  timeoutMs: number;
}

export interface HttpResponse {
  status: number;
  headers: Headers;
  bodyText: string;
  json<T = unknown>(): T | undefined;
}

export interface HttpClient {
  request(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<HttpResponse>;
}

export interface Probe {
  id: string;
  title: string;
  /** Qué clase de vulnerabilidad busca. */
  category: string;
  run(ctx: ProbeContext): Promise<Finding[]>;
}
