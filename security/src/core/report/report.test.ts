import { describe, expect, it } from 'vitest';
import type { ScanResult } from '../engine';
import { Severity } from '../finding';
import { toJson } from './json';
import { toMarkdown } from './markdown';
import { toSarif } from './sarif';
import { toConsole } from './console';

const result: ScanResult = {
  target: 'https://panter-api-staging.panter.workers.dev',
  startedAt: '2026-12-06T00:00:00.000Z',
  finishedAt: '2026-12-06T00:00:01.000Z',
  findings: [
    {
      id: 'auth-not-enforced',
      scanner: 'auth-enforcement',
      severity: Severity.CRITICAL,
      title: 'Ruta protegida accesible',
      description: 'desc',
      remediation: 'arregla',
      evidence: { request: 'GET /admin/users', expected: '401', observed: 'HTTP 200' },
      references: ['OWASP API1:2023'],
    },
  ],
  errors: [{ scanner: 'x', message: 'boom' }],
  summary: {
    total: 1,
    bySeverity: { info: 0, low: 0, medium: 0, high: 0, critical: 1 },
    highest: Severity.CRITICAL,
  },
};

describe('reporteros', () => {
  it('markdown incluye resumen, hallazgo y errores', () => {
    const md = toMarkdown(result);
    expect(md).toContain('Ruta protegida accesible');
    expect(md).toContain('GET /admin/users');
    expect(md).toContain('Escáneres con error');
  });

  it('json es parseable y conserva los hallazgos', () => {
    const parsed = JSON.parse(toJson(result)) as ScanResult;
    expect(parsed.findings).toHaveLength(1);
    expect(parsed.findings[0]?.id).toBe('auth-not-enforced');
  });

  it('sarif es válido y mapea severidad a level error', () => {
    const sarif = JSON.parse(toSarif(result));
    expect(sarif.version).toBe('2.1.0');
    expect(sarif.runs[0].results[0].level).toBe('error');
    expect(sarif.runs[0].tool.driver.rules[0].id).toBe('auth-not-enforced');
  });

  it('console lista el hallazgo', () => {
    const text = toConsole(result);
    expect(text).toContain('[CRITICAL]');
    expect(text).toContain('Ruta protegida accesible');
  });
});
