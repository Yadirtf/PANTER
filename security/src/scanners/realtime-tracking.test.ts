import { describe, expect, it } from 'vitest';
import { HttpProbe } from '../core/http';
import type { RealtimeAccess, ScanContext } from '../core/scanner';
import { Target } from '../core/target';
import { PANTER_API_ENDPOINTS } from '../endpoints';
import { makeFetch, type FakeHandler } from '../testing/fake-server';
import { fakeContext } from '../testing/context';
import { realtimeTrackingScanner } from './realtime-tracking';

function realtimeAccess(
  handler: FakeHandler,
  openSocket: RealtimeAccess['openSocket'],
): RealtimeAccess {
  const target = Target.create({ baseUrl: 'https://panter-realtime-staging.panter.workers.dev' });
  const http = new HttpProbe(target, {
    fetchImpl: makeFetch(handler),
    minDelayMs: 0,
    sleep: async () => {},
  });
  return { http, wsUrl: 'wss://panter-realtime-staging.panter.workers.dev', openSocket };
}

function ctxWithRealtime(realtime: RealtimeAccess): ScanContext {
  // El objetivo HTTP principal no se usa en este escáner; basta un contexto base con realtime.
  const base = fakeContext(makeFetch(() => ({ status: 404 })));
  return { ...base, endpoints: PANTER_API_ENDPOINTS, realtime };
}

const rejectSocket: RealtimeAccess['openSocket'] = async () => 'rejected';
const openSocket: RealtimeAccess['openSocket'] = async () => 'open';

describe('realtimeTrackingScanner', () => {
  it('no reporta nada sin --realtime', async () => {
    const ctx = fakeContext(makeFetch(() => ({ status: 404 })));
    expect(await realtimeTrackingScanner.scan(ctx)).toEqual([]);
  });

  it('no reporta nada cuando el endpoint interno exige clave (401) y el WS se rechaza', async () => {
    const realtime = realtimeAccess(() => ({ status: 401 }), rejectSocket);
    expect(await realtimeTrackingScanner.scan(ctxWithRealtime(realtime))).toEqual([]);
  });

  it('acepta 503 (no configurado) en el endpoint interno como correcto', async () => {
    const realtime = realtimeAccess(() => ({ status: 503 }), rejectSocket);
    expect(await realtimeTrackingScanner.scan(ctxWithRealtime(realtime))).toEqual([]);
  });

  it('reporta crítico si el endpoint interno responde 200 sin clave', async () => {
    const realtime = realtimeAccess(() => ({ status: 200, body: '{"drivers":[]}' }), rejectSocket);
    const findings = await realtimeTrackingScanner.scan(ctxWithRealtime(realtime));
    expect(findings.map((f) => f.id)).toContain('realtime-internal-exposed');
    expect(findings.find((f) => f.id === 'realtime-internal-exposed')!.severity).toBe('critical');
  });

  it('reporta crítico si el WebSocket /ws/driver abre sin token', async () => {
    const realtime = realtimeAccess(() => ({ status: 401 }), openSocket);
    const findings = await realtimeTrackingScanner.scan(ctxWithRealtime(realtime));
    expect(findings.map((f) => f.id)).toContain('realtime-ws-unauthenticated');
  });
});
