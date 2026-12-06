import type { HttpClient, HttpResponse } from './types';

/**
 * Cliente HTTP mínimo sobre `fetch` global (Node 20+). Aplica timeout por petición y nunca sigue
 * redirecciones automáticamente (para observar 3xx tal cual). No guarda cookies ni credenciales:
 * cada petición lleva solo lo que el probe decide.
 */
export function createHttpClient(defaultTimeoutMs: number): HttpClient {
  return {
    async request(url, init = {}): Promise<HttpResponse> {
      const { timeoutMs, ...rest } = init;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs ?? defaultTimeoutMs);
      try {
        const res = await fetch(url, {
          redirect: 'manual',
          ...rest,
          signal: controller.signal,
        });
        const bodyText = await res.text();
        return {
          status: res.status,
          headers: res.headers,
          bodyText,
          json<T = unknown>(): T | undefined {
            try {
              return JSON.parse(bodyText) as T;
            } catch {
              return undefined;
            }
          },
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
