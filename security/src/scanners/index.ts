/**
 * Registro de escáneres. Para añadir una clase de vulnerabilidad, crea un archivo en esta carpeta
 * que exporte un `Scanner` y agrégalo aquí. El motor no conoce escáneres concretos: solo esta lista.
 */
import type { Scanner } from '../core/scanner';
import { authEnforcementScanner } from './auth-enforcement';
import { corsScanner } from './cors';
import { errorDisclosureScanner } from './error-disclosure';
import { httpMethodsScanner } from './http-methods';
import { injectionScanner } from './injection';
import { jwtTamperingScanner } from './jwt-tampering';
import { pathTraversalScanner } from './path-traversal';
import { rateLimitScanner } from './rate-limit';
import { realtimeTrackingScanner } from './realtime-tracking';
import { securityHeadersScanner } from './security-headers';

/** Todos los escáneres disponibles, en el orden en que se ejecutan. */
export const ALL_SCANNERS: readonly Scanner[] = [
  securityHeadersScanner,
  corsScanner,
  authEnforcementScanner,
  jwtTamperingScanner,
  pathTraversalScanner,
  injectionScanner,
  errorDisclosureScanner,
  httpMethodsScanner,
  rateLimitScanner,
  realtimeTrackingScanner,
];

/** Devuelve los escáneres cuyo nombre esté en `names` (o todos si `names` está vacío). */
export function selectScanners(names: readonly string[]): Scanner[] {
  if (names.length === 0) return [...ALL_SCANNERS];
  const set = new Set(names);
  return ALL_SCANNERS.filter((scanner) => set.has(scanner.name));
}
