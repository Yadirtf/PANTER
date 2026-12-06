import type { Env } from './env';
import { buildHealth } from './modules/health/domain/health';
import { handleDriverSocket } from './modules/tracking/http/driver-socket';
import { handleInternalNearby } from './modules/tracking/http/nearby';

export { DriverTracker } from './objects/driver-tracker';
export { OpsHub } from './objects/ops-hub';
export { TripRoom } from './objects/trip-room';
export { ZoneIndex } from './objects/zone-index';

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/health') {
      return Response.json(buildHealth(env.APP_VERSION, env.GIT_COMMIT));
    }

    // HU-501: WebSocket de rastreo del conductor (autenticado con JWT en modo driver).
    if (request.method === 'GET' && url.pathname === '/ws/driver') {
      return handleDriverSocket(request, env);
    }

    // HU-501: consulta interna de conductores cercanos (solo panter-api por Service Binding).
    if (request.method === 'GET' && url.pathname === '/internal/drivers/nearby') {
      return handleInternalNearby(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/ws/ops') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Se esperaba Upgrade: websocket', { status: 426 });
      }
      const stub = env.OPS_HUB.get(env.OPS_HUB.idFromName('global'));
      return stub.fetch(request);
    }

    return Response.json({ error: 'not_found' }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
