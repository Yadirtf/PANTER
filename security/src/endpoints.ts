/**
 * Mapa declarativo de los endpoints de la API de PANTER (`api/core`). Los escáneres lo leen para
 * saber qué probar y qué esperar (p. ej. qué rutas exigen autenticación). Mantener este mapa en
 * un solo sitio evita que cada escáner redescubra la superficie de ataque.
 *
 * `auth: 'required'` = la ruta pasa por `requireAuth` y debe responder 401 sin token válido.
 * `auth: 'public'`   = accesible sin token.
 */

export type EndpointAuth = 'public' | 'required';

export interface ApiEndpoint {
  readonly method: string;
  /** Ruta concreta (sin parámetros de ruta variables cuando es posible). */
  readonly path: string;
  readonly auth: EndpointAuth;
  /** Descripción corta. */
  readonly summary: string;
}

/**
 * Superficie de la API al 2026-12 (ver `api/core/src/index.ts`). Para las rutas con parámetros se
 * usa un valor de ejemplo inocuo. Los escáneres que necesiten un cuerpo lo arman por su cuenta.
 */
export const PANTER_API_ENDPOINTS: readonly ApiEndpoint[] = [
  { method: 'GET', path: '/health', auth: 'public', summary: 'Estado del servicio' },
  { method: 'GET', path: '/openapi.json', auth: 'public', summary: 'Especificación OpenAPI' },
  { method: 'GET', path: '/.well-known/jwks.json', auth: 'public', summary: 'JWKS público' },
  { method: 'POST', path: '/auth/otp/request', auth: 'public', summary: 'Pedir código OTP' },
  { method: 'POST', path: '/auth/otp/verify', auth: 'public', summary: 'Verificar OTP' },
  { method: 'POST', path: '/auth/refresh', auth: 'public', summary: 'Renovar sesión' },
  { method: 'POST', path: '/auth/logout', auth: 'public', summary: 'Cerrar sesión' },
  { method: 'GET', path: '/tiles/basemap.json', auth: 'public', summary: 'Manifiesto del mapa' },
  { method: 'GET', path: '/me', auth: 'required', summary: 'Perfil del usuario' },
  { method: 'GET', path: '/me/driver', auth: 'required', summary: 'Perfil de conductor' },
  { method: 'POST', path: '/me/mode', auth: 'required', summary: 'Cambiar modo activo' },
  { method: 'GET', path: '/routes', auth: 'required', summary: 'Ruta entre dos puntos' },
  { method: 'POST', path: '/fares/estimate', auth: 'required', summary: 'Estimado de tarifa' },
  { method: 'GET', path: '/areas', auth: 'required', summary: 'Barrios y veredas' },
  { method: 'GET', path: '/places', auth: 'required', summary: 'Lugares de interés' },
  {
    method: 'GET',
    path: '/drivers/nearby',
    auth: 'required',
    summary: 'Conductores cercanos (HU-501)',
  },
  { method: 'GET', path: '/admin/users', auth: 'required', summary: 'Usuarios (ADMIN)' },
  { method: 'GET', path: '/admin/fares', auth: 'required', summary: 'Tarifas (ADMIN)' },
  { method: 'GET', path: '/admin/drivers', auth: 'required', summary: 'Conductores (ADMIN)' },
] as const;
