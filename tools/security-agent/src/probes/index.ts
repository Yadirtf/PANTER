import type { Probe } from '../core/types';
import { authRequiredProbe } from './auth-required';
import { authzMatrixProbe } from './authz-matrix';
import { errorLeakageProbe } from './error-leakage';
import { internalEndpointProbe } from './internal-endpoint';
import { jwtTamperingProbe } from './jwt-tampering';
import { otpRateLimitProbe } from './otp-rate-limit';
import { securityHeadersProbe } from './security-headers';
import { websocketAuthProbe } from './websocket-auth';

/** Registro de todos los probes del agente. */
export const ALL_PROBES: Probe[] = [
  authRequiredProbe,
  jwtTamperingProbe,
  authzMatrixProbe,
  internalEndpointProbe,
  websocketAuthProbe,
  otpRateLimitProbe,
  errorLeakageProbe,
  securityHeadersProbe,
];
