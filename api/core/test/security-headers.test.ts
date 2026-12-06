import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import app from '../src/index';

/** Cabeceras que debe llevar toda respuesta de la API (menos /tiles). */
const EXPECTED: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
};

describe('cabeceras de seguridad', () => {
  it('están en una respuesta normal (200)', async () => {
    const res = await app.request('/health', {}, env);
    expect(res.status).toBe(200);
    for (const [header, value] of Object.entries(EXPECTED)) {
      expect(res.headers.get(header)).toBe(value);
    }
  });

  it('están también en una respuesta de error (404)', async () => {
    const res = await app.request('/no-existe', {}, env);
    expect(res.status).toBe(404);
    for (const [header, value] of Object.entries(EXPECTED)) {
      expect(res.headers.get(header)).toBe(value);
    }
  });

  it('no alteran la política abierta de /tiles', async () => {
    // /tiles se monta antes del middleware: conserva su CORS abierto y no recibe X-Frame-Options.
    const res = await app.request('/tiles/basemap.json', {}, env);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('x-frame-options')).toBeNull();
  });
});
