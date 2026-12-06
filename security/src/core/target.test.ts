import { describe, expect, it } from 'vitest';
import { isHostAllowed, Target, TargetError } from './target';

describe('isHostAllowed', () => {
  it('permite localhost y los Workers de PANTER', () => {
    expect(isHostAllowed('localhost')).toBe(true);
    expect(isHostAllowed('127.0.0.1')).toBe(true);
    expect(isHostAllowed('panter-api-staging.panter.workers.dev')).toBe(true);
  });

  it('rechaza hosts de terceros salvo autorización explícita', () => {
    expect(isHostAllowed('example.com')).toBe(false);
    expect(isHostAllowed('evil.workers.dev')).toBe(false);
    expect(isHostAllowed('api.midominio.com', ['api.midominio.com'])).toBe(true);
  });
});

describe('Target.create', () => {
  it('normaliza la baseUrl y expone el origen', () => {
    const t = Target.create({ baseUrl: 'https://panter-api-staging.panter.workers.dev/' });
    expect(t.baseUrl).toBe('https://panter-api-staging.panter.workers.dev');
    expect(t.host).toBe('panter-api-staging.panter.workers.dev');
    expect(t.safeMode).toBe(true);
  });

  it('rechaza un host no autorizado', () => {
    expect(() => Target.create({ baseUrl: 'https://evil.example.com' })).toThrow(TargetError);
  });

  it('rechaza un protocolo no soportado', () => {
    expect(() => Target.create({ baseUrl: 'ftp://localhost' })).toThrow(TargetError);
  });
});
