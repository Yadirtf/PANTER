import { describe, expect, it } from 'vitest';
import { fakeContext, fakeTarget } from '../testing/context';
import {
  makeFetch,
  securePanterHandler,
  SECURE_HEADERS,
  type FakeHandler,
} from '../testing/fake-server';
import { ALL_SCANNERS } from './index';
import { authEnforcementScanner } from './auth-enforcement';
import { corsScanner } from './cors';
import { errorDisclosureScanner } from './error-disclosure';
import { httpMethodsScanner } from './http-methods';
import { injectionScanner } from './injection';
import { jwtTamperingScanner } from './jwt-tampering';
import { pathTraversalScanner } from './path-traversal';
import { rateLimitScanner } from './rate-limit';
import { securityHeadersScanner } from './security-headers';

/** El servidor seguro no debe producir ningún hallazgo en ningún escáner. */
describe('servidor seguro', () => {
  for (const scanner of ALL_SCANNERS) {
    it(`${scanner.name}: sin hallazgos`, async () => {
      const ctx = fakeContext(makeFetch(securePanterHandler()));
      expect(await scanner.scan(ctx)).toEqual([]);
    });
  }
});

describe('security-headers', () => {
  it('detecta cabeceras ausentes', async () => {
    const handler: FakeHandler = () => ({ status: 200, headers: {}, body: '{}' });
    const findings = await securityHeadersScanner.scan(fakeContext(makeFetch(handler)));
    const ids = findings.map((f) => f.id);
    expect(ids).toContain('missing-security-header-x-content-type-options');
    expect(ids).toContain('missing-security-header-x-frame-options');
  });

  it('marca el fingerprint del servidor', async () => {
    const handler: FakeHandler = () => ({
      status: 200,
      headers: { ...SECURE_HEADERS, 'x-powered-by': 'Express' },
      body: '{}',
    });
    const findings = await securityHeadersScanner.scan(fakeContext(makeFetch(handler)));
    expect(findings.some((f) => f.id === 'server-fingerprint-x-powered-by')).toBe(true);
  });
});

describe('cors', () => {
  it('detecta reflejo de origen con credenciales', async () => {
    const handler: FakeHandler = (req) => ({
      status: 204,
      headers: {
        'access-control-allow-origin': req.headers.get('origin') ?? '',
        'access-control-allow-credentials': 'true',
      },
    });
    const findings = await corsScanner.scan(fakeContext(makeFetch(handler)));
    expect(findings[0]?.id).toBe('cors-origin-reflected');
    expect(findings[0]?.severity).toBe('high');
  });
});

describe('auth-enforcement', () => {
  it('detecta una ruta protegida abierta', async () => {
    const handler: FakeHandler = (req) =>
      req.path === '/admin/users'
        ? { status: 200, body: '[{"id":"1"}]' }
        : { status: 401, body: '{}' };
    const findings = await authEnforcementScanner.scan(fakeContext(makeFetch(handler)));
    const admin = findings.find((f) => f.evidence.request.includes('/admin/users'));
    expect(admin?.id).toBe('auth-not-enforced');
    expect(admin?.severity).toBe('critical');
  });
});

describe('jwt-tampering', () => {
  it('detecta que se acepta alg:none', async () => {
    const handler: FakeHandler = (req) => {
      if (req.path === '/.well-known/jwks.json') return { status: 404 };
      const auth = req.headers.get('authorization') ?? '';
      // Acepta cualquier token (verificación rota).
      return auth.startsWith('Bearer ') ? { status: 200, body: '{"ok":true}' } : { status: 401 };
    };
    const findings = await jwtTamperingScanner.scan(fakeContext(makeFetch(handler)));
    expect(findings.some((f) => f.id === 'jwt-alg-none-accepted')).toBe(true);
    expect(findings.every((f) => f.severity === 'critical')).toBe(true);
  });
});

describe('path-traversal', () => {
  it('detecta que el mapa sirve nombres fuera de la lista', async () => {
    const handler: FakeHandler = (req) =>
      req.path.startsWith('/tiles/') ? { status: 200, body: 'root:x:0:0' } : { status: 404 };
    const findings = await pathTraversalScanner.scan(fakeContext(makeFetch(handler)));
    expect(findings[0]?.id).toBe('tiles-path-traversal');
  });
});

describe('injection', () => {
  it('detecta un error de motor de base de datos', async () => {
    const handler: FakeHandler = () => ({
      status: 500,
      body: '{"error":{"message":"syntax error at or near \\"OR\\""}}',
    });
    const findings = await injectionScanner.scan(fakeContext(makeFetch(handler)));
    expect(findings[0]?.id).toBe('sql-error-disclosure');
  });
});

describe('error-disclosure', () => {
  it('detecta una traza de pila', async () => {
    const handler: FakeHandler = () => ({
      status: 500,
      body: 'TypeError: boom\n    at handler (/home/user/app/index.ts:42:10)',
    });
    const findings = await errorDisclosureScanner.scan(fakeContext(makeFetch(handler)));
    expect(findings[0]?.id).toBe('error-information-disclosure');
  });
});

describe('http-methods', () => {
  it('detecta TRACE habilitado', async () => {
    const handler: FakeHandler = (req) =>
      req.method === 'TRACE' ? { status: 200 } : { status: 404 };
    const findings = await httpMethodsScanner.scan(fakeContext(makeFetch(handler)));
    expect(findings[0]?.id).toBe('http-trace-enabled');
  });
});

describe('rate-limit', () => {
  it('se omite en modo seguro', async () => {
    const handler: FakeHandler = () => ({ status: 401 });
    const ctx = fakeContext(makeFetch(handler), fakeTarget({ safeMode: true }));
    expect(await rateLimitScanner.scan(ctx)).toEqual([]);
  });

  it('reporta ausencia de 429 en modo unsafe', async () => {
    const handler: FakeHandler = () => ({ status: 401 });
    const ctx = fakeContext(makeFetch(handler), fakeTarget({ safeMode: false }));
    const findings = await rateLimitScanner.scan(ctx);
    expect(findings[0]?.id).toBe('no-rate-limit-observed');
  });

  it('no reporta si aparece un 429', async () => {
    let n = 0;
    const handler: FakeHandler = () => ({ status: n++ < 3 ? 401 : 429 });
    const ctx = fakeContext(makeFetch(handler), fakeTarget({ safeMode: false }));
    expect(await rateLimitScanner.scan(ctx)).toEqual([]);
  });
});
