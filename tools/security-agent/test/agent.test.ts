import { describe, expect, it } from 'vitest';
import { buildReport, exitCode } from '../src/core/report';
import type { ProbeOutcome } from '../src/core/runner';
import { runProbes } from '../src/core/runner';
import type { HttpClient, HttpResponse, Probe, ProbeContext } from '../src/core/types';
import { Severity } from '../src/core/types';
import { authRequiredProbe } from '../src/probes/auth-required';
import { jwtTamperingProbe } from '../src/probes/jwt-tampering';

/** HttpClient simulado: responde según la ruta. */
function fakeHttp(byPath: (path: string) => { status: number; body?: string }): HttpClient {
  return {
    async request(url): Promise<HttpResponse> {
      const path = new URL(url).pathname + new URL(url).search;
      const { status, body = '' } = byPath(path);
      return {
        status,
        headers: new Headers(),
        bodyText: body,
        json: () => {
          try {
            return JSON.parse(body);
          } catch {
            return undefined;
          }
        },
      };
    },
  };
}

function ctx(http: HttpClient): ProbeContext {
  return { target: { apiBaseUrl: 'https://api.test' }, http, timeoutMs: 1000 };
}

describe('authRequiredProbe', () => {
  it('no reporta nada cuando todo responde 401', async () => {
    const findings = await authRequiredProbe.run(ctx(fakeHttp(() => ({ status: 401 }))));
    expect(findings).toHaveLength(0);
  });

  it('reporta crítico cuando un endpoint protegido responde 200', async () => {
    const http = fakeHttp((path) => ({ status: path.startsWith('/me') ? 200 : 401 }));
    const findings = await authRequiredProbe.run(ctx(http));
    expect(findings).toHaveLength(1);
    expect(findings[0]!.severity).toBe(Severity.CRITICAL);
    expect(findings[0]!.title).toContain('/me');
  });
});

describe('jwtTamperingProbe', () => {
  it('reporta crítico si /me acepta un token alg:none', async () => {
    const http = fakeHttp(() => ({ status: 200 }));
    const findings = await jwtTamperingProbe.run(ctx(http));
    expect(findings.some((f) => f.severity === Severity.CRITICAL)).toBe(true);
  });

  it('no reporta nada si siempre responde 401', async () => {
    const http = fakeHttp(() => ({ status: 401 }));
    expect(await jwtTamperingProbe.run(ctx(http))).toHaveLength(0);
  });
});

describe('buildReport / exitCode', () => {
  const probe: Probe = { id: 'x', title: 'x', category: 'x', run: async () => [] };
  const outcome = (sev: Severity): ProbeOutcome => ({
    probe,
    findings: [{ probeId: 'x', severity: sev, title: 't', detail: 'd' }],
  });

  it('ordena por severidad y cuenta', () => {
    const report = buildReport([outcome(Severity.LOW), outcome(Severity.CRITICAL)]);
    expect(report.findings[0]!.severity).toBe(Severity.CRITICAL);
    expect(report.highest).toBe(Severity.CRITICAL);
    expect(report.countsBySeverity.critical).toBe(1);
    expect(report.countsBySeverity.low).toBe(1);
  });

  it('exitCode falla desde el umbral indicado', () => {
    const report = buildReport([outcome(Severity.MEDIUM)]);
    expect(exitCode(report, Severity.HIGH)).toBe(0);
    expect(exitCode(report, Severity.MEDIUM)).toBe(1);
  });

  it('un probe que lanza no detiene al resto', async () => {
    const boom: Probe = {
      id: 'boom',
      title: 'boom',
      category: 'x',
      run: async () => {
        throw new Error('objetivo caído');
      },
    };
    const outcomes = await runProbes([boom, probe], ctx(fakeHttp(() => ({ status: 401 }))));
    expect(outcomes[0]!.error).toBe('objetivo caído');
    expect(outcomes[1]!.findings).toEqual([]);
  });
});
