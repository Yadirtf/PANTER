/** Utilidades para construir un `ScanContext` contra un servidor de prueba, sin red ni esperas. */
import { HttpProbe, type FetchLike } from '../core/http';
import type { ScanContext } from '../core/scanner';
import { Target } from '../core/target';
import { PANTER_API_ENDPOINTS } from '../endpoints';

export function fakeTarget(options: { safeMode?: boolean; accessToken?: string } = {}): Target {
  return Target.create({
    baseUrl: 'https://panter-api-staging.panter.workers.dev',
    safeMode: options.safeMode ?? true,
    accessToken: options.accessToken,
  });
}

export function fakeContext(fetchImpl: FetchLike, target = fakeTarget()): ScanContext {
  const http = new HttpProbe(target, { fetchImpl, minDelayMs: 0, sleep: async () => {} });
  return { target, http, endpoints: PANTER_API_ENDPOINTS, log: () => {} };
}
