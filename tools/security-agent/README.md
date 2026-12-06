# Agente de seguridad de PANTER

Herramienta de línea de comandos que **ataca la API de PANTER (la propia) y reporta
vulnerabilidades** para corregirlas de inmediato. Es defensiva: solo debe apuntarse a
infraestructura propia y autorizada (staging o un despliegue de pruebas), nunca a terceros.

## Qué prueba

Cada comprobación es un _probe_ independiente (`src/probes/`), fácil de ampliar:

| Probe               | Busca                                                                   |
| ------------------- | ----------------------------------------------------------------------- |
| `auth-required`     | Endpoints protegidos accesibles sin token (deberían dar 401).           |
| `jwt-tampering`     | Tokens `alg:none`, firma inválida o basura aceptados (escalada).        |
| `authz-matrix`      | Rol insuficiente que entra a rutas de personal (RBAC; necesita tokens). |
| `internal-endpoint` | `/internal/drivers/nearby` de realtime accesible sin la clave interna.  |
| `websocket-auth`    | `/ws/driver` que abre sin token válido en modo conductor.               |
| `otp-rate-limit`    | Falta de límite de frecuencia del OTP (prueba activa, envía correos).   |
| `error-leakage`     | Respuestas de error que filtran pila o rutas internas.                  |
| `security-headers`  | CORS abierto con credenciales u orígenes reflejados sin validar.        |

Los hallazgos se ordenan por severidad (`critical` → `info`). El agente **sale con código 1**
cuando hay hallazgos de severidad igual o superior a `--fail-from` (por defecto `high`), para
poder cortar un pipeline de CI.

## Requisitos

- Node.js **22.6+** (usa `fetch` y `WebSocket` globales y ejecuta TypeScript con
  `--experimental-strip-types`).

## Uso

```bash
# Básico (solo panter-api)
pnpm --filter @panter/security-agent start -- --api https://panter-api-staging.ejemplo.workers.dev

# Completo, incluyendo realtime y RBAC con tokens reales (eco del OTP en staging)
pnpm --filter @panter/security-agent start -- \
  --api        https://panter-api-staging.ejemplo.workers.dev \
  --realtime   https://panter-realtime-staging.ejemplo.workers.dev \
  --realtime-ws wss://panter-realtime-staging.ejemplo.workers.dev \
  --passenger-token "$PASSENGER_JWT" \
  --driver-token    "$DRIVER_JWT" \
  --json
```

### Opciones

- `--api <url>` (obligatoria): URL base de `panter-api`.
- `--realtime <url>`: URL base HTTP de `panter-realtime` (para el endpoint interno).
- `--realtime-ws <wss://...>`: URL WebSocket de `panter-realtime` (para `/ws/driver`).
- `--passenger-token`, `--driver-token`, `--staff-token`: JWT reales para probar el RBAC. Sin
  ellos, el probe de autorización se omite con un aviso.
- `--otp-probe-email <correo>`: ejecuta la prueba **activa** del límite del OTP. **Envía correos
  reales**; úsalo solo con un correo de pruebas en staging.
- `--timeout <ms>`: timeout por petición (por defecto 8000).
- `--fail-from <critical|high|medium|low|info>`: severidad mínima que hace salir con código 1.
- `--json`: imprime el informe como JSON (para CI).

## Diseño

- `src/core/`: tipos, cliente HTTP, orquestador (ejecuta los probes en secuencia para no parecer
  un ataque de denegación de servicio) e informe.
- `src/probes/`: un archivo por comprobación, registrados en `src/probes/index.ts`. Para añadir
  una, crea un `Probe` y agrégalo al registro.

No se registran ni envían datos personales ni secretos: las evidencias son método, ruta y estado.
