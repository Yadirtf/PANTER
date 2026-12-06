import { describe, expect, it } from 'vitest';
import { ConfigError, parseConfig } from './config';
import { Severity } from './core/finding';

describe('parseConfig', () => {
  it('usa valores por defecto seguros', () => {
    const c = parseConfig(['--target', 'http://localhost:8787']);
    expect(c.target).toBe('http://localhost:8787');
    expect(c.safeMode).toBe(true);
    expect(c.format).toBe('console');
    expect(c.failOn).toBe(Severity.MEDIUM);
  });

  it('toma el objetivo del entorno', () => {
    const c = parseConfig([], { PANTER_TARGET: 'http://localhost:8787' });
    expect(c.target).toBe('http://localhost:8787');
  });

  it('parsea banderas y listas', () => {
    const c = parseConfig([
      '--target',
      'http://localhost',
      '--unsafe',
      '--allow-host',
      'a.com',
      '--allow-host',
      'b.com',
      '--only',
      'cors,security-headers',
      '--format',
      'sarif',
      '--fail-on',
      'high',
    ]);
    expect(c.safeMode).toBe(false);
    expect(c.allowHosts).toEqual(['a.com', 'b.com']);
    expect(c.only).toEqual(['cors', 'security-headers']);
    expect(c.format).toBe('sarif');
    expect(c.failOn).toBe('high');
  });

  it('exige objetivo', () => {
    expect(() => parseConfig([])).toThrow(ConfigError);
  });

  it('rechaza formato y severidad inválidos', () => {
    expect(() => parseConfig(['--target', 'http://localhost', '--format', 'xml'])).toThrow(
      ConfigError,
    );
    expect(() => parseConfig(['--target', 'http://localhost', '--fail-on', 'huge'])).toThrow(
      ConfigError,
    );
  });
});
