import type { MiddlewareHandler } from 'hono';
import type { AppBindings } from '../../env';

/**
 * Cabeceras de seguridad para todas las respuestas de la API (menos /tiles, que se monta antes y
 * tiene su propia política de mapa público). Son adecuadas para una API JSON:
 *
 * - `X-Content-Type-Options: nosniff`: el navegador no infiere el tipo de contenido.
 * - `X-Frame-Options: DENY`: la respuesta no puede incrustarse en un frame (anti-clickjacking).
 * - `Referrer-Policy: no-referrer`: la URL (que puede llevar tokens, p. ej. el de documentos) no
 *   viaja en el encabezado Referer.
 *
 * Se aplican después de ejecutar el handler para que también cubran las respuestas de error
 * (que `errorHandler` genera con `c.json`). No se fija HSTS aquí: en producción lo añade el borde
 * de Cloudflare, y en local (http) sería contraproducente.
 */
export function securityHeaders(): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    await next();
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('X-Frame-Options', 'DENY');
    c.res.headers.set('Referrer-Policy', 'no-referrer');
  };
}
