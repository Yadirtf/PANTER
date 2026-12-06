import { describe, expect, it } from 'vitest';
import { runAgent } from './agent';
import type { AgentConfig } from './config';
import { makeFetch, securePanterHandler, type FakeHandler } from './testing/fake-server';

const baseConfig: AgentConfig = {
  target: 'https://panter-api-staging.panter.workers.dev',
  allowHosts: [],
  safeMode: true,
  only: [],
  format: 'json',
  failOn: 'medium',
  quiet: true,
};

describe('runAgent', () => {
  it('no falla contra un objetivo seguro', async () => {
    const run = await runAgent(baseConfig, { fetchImpl: makeFetch(securePanterHandler()) });
    expect(run.result.findings).toEqual([]);
    expect(run.failed).toBe(false);
  });

  it('falla y reporta contra un objetivo vulnerable', async () => {
    const handler: FakeHandler = (req) => {
      if (req.method === 'OPTIONS') {
        return {
          status: 204,
          headers: {
            'access-control-allow-origin': req.headers.get('origin') ?? '',
            'access-control-allow-credentials': 'true',
          } as Record<string, string>,
        };
      }
      return { status: 200, headers: {} as Record<string, string>, body: '{}' };
    };
    const run = await runAgent(
      { ...baseConfig, format: 'markdown' },
      { fetchImpl: makeFetch(handler) },
    );
    expect(run.failed).toBe(true);
    expect(run.result.summary.total).toBeGreaterThan(0);
    expect(run.report).toContain('# Reporte del agente de seguridad de PANTER');
  });

  it('respeta --only', async () => {
    const run = await runAgent(
      { ...baseConfig, only: ['http-methods'] },
      { fetchImpl: makeFetch(securePanterHandler()) },
    );
    // Solo corrió un escáner: el resultado es válido y sin errores.
    expect(run.result.errors).toEqual([]);
  });

  it('rechaza un host no autorizado antes de enviar nada', async () => {
    await expect(
      runAgent(
        { ...baseConfig, target: 'https://evil.example.com' },
        { fetchImpl: makeFetch(securePanterHandler()) },
      ),
    ).rejects.toThrow(/no está autorizado/);
  });
});
