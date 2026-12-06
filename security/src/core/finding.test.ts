import { describe, expect, it } from 'vitest';
import { makeFinding, meetsThreshold, Severity, severityRank } from './finding';

describe('severity', () => {
  it('ordena de info a critical', () => {
    expect(severityRank(Severity.INFO)).toBeLessThan(severityRank(Severity.CRITICAL));
    expect(severityRank(Severity.MEDIUM)).toBeLessThan(severityRank(Severity.HIGH));
  });

  it('meetsThreshold compara contra el umbral', () => {
    expect(meetsThreshold(Severity.HIGH, Severity.MEDIUM)).toBe(true);
    expect(meetsThreshold(Severity.LOW, Severity.MEDIUM)).toBe(false);
    expect(meetsThreshold(Severity.MEDIUM, Severity.MEDIUM)).toBe(true);
  });
});

describe('makeFinding', () => {
  const base = {
    id: 'x',
    scanner: 's',
    severity: Severity.LOW,
    title: 't',
    description: 'd',
    remediation: 'r',
    evidence: { request: 'GET /', expected: 'e', observed: 'o' },
  };

  it('acepta un hallazgo completo', () => {
    expect(makeFinding(base).id).toBe('x');
  });

  it('rechaza campos obligatorios vacíos', () => {
    expect(() => makeFinding({ ...base, title: '  ' })).toThrow(/title/);
  });
});
