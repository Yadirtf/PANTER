import {
  AccessTokenClaimsSchema,
  JWT_AUDIENCE,
  JWT_ISSUER,
  type AccessTokenClaims,
} from '@panter/contracts';
import { errors, importSPKI, jwtVerify } from 'jose';

/**
 * Verificación del access token en `panter-realtime` (HU-501). El WebSocket del conductor viene
 * firmado por `panter-api` (RS256, JWKS); aquí se comprueba con la misma llave pública (variable
 * `JWT_PUBLIC_KEY`) para autenticar la conexión sin llamar de vuelta a la API en cada mensaje.
 *
 * Es un verificador aislado a propósito: realtime y api son Workers distintos (contextos
 * acotados separados) y solo comparten el contrato de claims (`@panter/contracts`), no código de
 * infraestructura.
 */

const JWT_ALG = 'RS256';
const CLOCK_TOLERANCE_SECONDS = 5;

/** Normaliza un PEM SPKI pegado con `\n` literales, espacios o saltos de Windows. */
function normalizePublicKeyPem(pem: string): string {
  const text = pem.replace(/\\n/g, '\n').trim();
  const match = /-----BEGIN PUBLIC KEY-----([\s\S]*?)-----END PUBLIC KEY-----/.exec(text);
  if (!match) {
    throw new Error('JWT_PUBLIC_KEY no es un PEM SPKI ("-----BEGIN PUBLIC KEY-----").');
  }
  const body = (match[1] ?? '').replace(/\s+/g, '');
  const lines = body.match(/.{1,64}/g) ?? [];
  return [`-----BEGIN PUBLIC KEY-----`, ...lines, `-----END PUBLIC KEY-----`].join('\n');
}

// Importar una llave RSA cuesta algunos ms; se reutiliza entre peticiones del mismo aislado.
type Key = Awaited<ReturnType<typeof importSPKI>>;
const keyCache = new Map<string, Promise<Key>>();

function publicKey(pem: string): Promise<Key> {
  const normalized = normalizePublicKeyPem(pem);
  let key = keyCache.get(normalized);
  if (!key) {
    key = importSPKI(normalized, JWT_ALG);
    keyCache.set(normalized, key);
    key.catch(() => keyCache.delete(normalized));
  }
  return key;
}

export type VerifyResult =
  | { ok: true; claims: AccessTokenClaims }
  | { ok: false; reason: 'expired' | 'invalid' | 'not_configured' };

export interface AccessTokenVerifier {
  verify(token: string): Promise<VerifyResult>;
}

/** Crea el verificador a partir de la llave pública en PEM (o `undefined` si no está configurada). */
export function createAccessTokenVerifier(publicKeyPem: string | undefined): AccessTokenVerifier {
  return {
    async verify(token) {
      if (!publicKeyPem) return { ok: false, reason: 'not_configured' };
      let key: Key;
      try {
        key = await publicKey(publicKeyPem);
      } catch {
        // Llave mal configurada: es un fallo del servidor, no del cliente.
        return { ok: false, reason: 'not_configured' };
      }
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: [JWT_ALG],
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
          clockTolerance: CLOCK_TOLERANCE_SECONDS,
        });
        const claims = AccessTokenClaimsSchema.safeParse(payload);
        if (!claims.success) return { ok: false, reason: 'invalid' };
        return { ok: true, claims: claims.data };
      } catch (error) {
        return { ok: false, reason: error instanceof errors.JWTExpired ? 'expired' : 'invalid' };
      }
    },
  };
}
