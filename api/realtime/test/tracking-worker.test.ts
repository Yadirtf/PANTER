import { exports } from 'cloudflare:workers';
import { ActiveMode } from '@panter/contracts';
import { describe, expect, it } from 'vitest';
import { INTERNAL_KEY_HEADER } from '../src/modules/tracking/http/nearby';
import { signTestToken, signWithForeignKey, TEST_DRIVER_ID } from './fixtures/jwt';

const BASE = 'https://realtime.test';
const INTERNAL_KEY = 'test-internal-key'; // igual que wrangler.jsonc (entorno de pruebas)

/** Cola de mensajes del WebSocket, para esperar uno a uno sin perder los que llegan antes. */
function messageQueue(ws: WebSocket) {
  const buffer: string[] = [];
  const waiters: ((value: string) => void)[] = [];
  ws.addEventListener('message', (event) => {
    const data = String(event.data);
    const waiter = waiters.shift();
    if (waiter) waiter(data);
    else buffer.push(data);
  });
  return {
    next(): Promise<unknown> {
      const raw = buffer.shift();
      if (raw !== undefined) return Promise.resolve(JSON.parse(raw));
      return new Promise((resolve) => waiters.push((v) => resolve(JSON.parse(v))));
    },
  };
}

async function openDriverSocket(token: string): Promise<WebSocket> {
  const res = await exports.default.fetch(`${BASE}/ws/driver`, {
    headers: { Upgrade: 'websocket', Authorization: `Bearer ${token}` },
  });
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  if (!ws) throw new Error('La respuesta no trae WebSocket');
  ws.accept();
  return ws;
}

async function nearby(params: Record<string, string>, key = INTERNAL_KEY): Promise<Response> {
  const qs = new URLSearchParams(params).toString();
  return exports.default.fetch(`${BASE}/internal/drivers/nearby?${qs}`, {
    headers: { [INTERNAL_KEY_HEADER]: key },
  });
}

describe('GET /ws/driver · autenticación', () => {
  it('exige Upgrade: websocket', async () => {
    const res = await exports.default.fetch(`${BASE}/ws/driver`);
    expect(res.status).toBe(426);
  });

  it('rechaza sin token', async () => {
    const res = await exports.default.fetch(`${BASE}/ws/driver`, {
      headers: { Upgrade: 'websocket' },
    });
    expect(res.status).toBe(401);
  });

  it('rechaza un token firmado con otra llave', async () => {
    const res = await exports.default.fetch(`${BASE}/ws/driver`, {
      headers: { Upgrade: 'websocket', Authorization: `Bearer ${await signWithForeignKey()}` },
    });
    expect(res.status).toBe(401);
  });

  it('rechaza un token vencido con TOKEN_EXPIRED', async () => {
    const token = await signTestToken({ ttlSeconds: -60 });
    const res = await exports.default.fetch(`${BASE}/ws/driver`, {
      headers: { Upgrade: 'websocket', Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'TOKEN_EXPIRED' });
  });

  it('rechaza a un pasajero (modo no driver) con 403', async () => {
    const token = await signTestToken({ activeMode: ActiveMode.PASSENGER, roles: ['PASSENGER'] });
    const res = await exports.default.fetch(`${BASE}/ws/driver`, {
      headers: { Upgrade: 'websocket', Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(403);
  });

  it('acepta a un conductor y envía "ready"', async () => {
    const ws = await openDriverSocket(await signTestToken());
    const queue = messageQueue(ws);
    expect(await queue.next()).toMatchObject({ type: 'ready', driverId: TEST_DRIVER_ID });
    ws.close(1000, 'fin');
  });
});

describe('rastreo e índice de cercanía', () => {
  it('indexa la posición y la devuelve en /internal/drivers/nearby', async () => {
    const ws = await openDriverSocket(await signTestToken({ sub: TEST_DRIVER_ID }));
    const queue = messageQueue(ws);
    expect(await queue.next()).toMatchObject({ type: 'ready' });

    ws.send(JSON.stringify({ type: 'position', lat: 1.0296, lng: -76.6166, at: Date.now() }));
    expect(await queue.next()).toMatchObject({ type: 'ack' });

    const res = await nearby({ lat: '1.0295', lng: '-76.6165', radius: '2000' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { drivers: { driverId: string }[] };
    expect(body.drivers.map((d) => d.driverId)).toContain(TEST_DRIVER_ID);

    ws.close(1000, 'fin');
  });

  it('rechaza un mensaje mal formado con error de protocolo', async () => {
    const ws = await openDriverSocket(await signTestToken());
    const queue = messageQueue(ws);
    expect(await queue.next()).toMatchObject({ type: 'ready' });
    ws.send(JSON.stringify({ type: 'teletransporte' }));
    expect(await queue.next()).toMatchObject({ type: 'error', code: 'invalid_message' });
    ws.close(1000, 'fin');
  });
});

describe('GET /internal/drivers/nearby · acceso', () => {
  it('rechaza sin la clave interna', async () => {
    const res = await nearby({ lat: '1.0295', lng: '-76.6165' }, '');
    expect(res.status).toBe(401);
  });

  it('rechaza con una clave interna incorrecta', async () => {
    const res = await nearby({ lat: '1.0295', lng: '-76.6165' }, 'clave-equivocada');
    expect(res.status).toBe(401);
  });

  it('valida los parámetros de la consulta', async () => {
    const res = await nearby({ lat: 'abc', lng: '-76.6165' });
    expect(res.status).toBe(400);
  });
});
