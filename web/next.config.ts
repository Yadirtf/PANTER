import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';
import type { NextConfig } from 'next';

/**
 * Cabeceras de seguridad para toda la web. Son las "seguras por defecto" que no dependen del
 * contenido de cada página (no se incluye una CSP estricta aquí para no romper el render de
 * Next.js; esa queda como trabajo aparte). HSTS fuerza HTTPS en el navegador; el resto evita
 * clickjacking, sniffing y fuga de la URL por el Referer.
 */
const SECURITY_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  // @panter/contracts y @panter/map-style se publican como TypeScript sin compilar (monorepo).
  transpilePackages: ['@panter/contracts', '@panter/map-style'],
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // forbidden() para responder 403 en /prohibido y /solo-personal (HU-107).
    authInterrupts: true,
  },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;

// Expone los bindings de Cloudflare (getCloudflareContext) durante `next dev`.
if (process.env.NODE_ENV === 'development') {
  void initOpenNextCloudflareForDev();
}
