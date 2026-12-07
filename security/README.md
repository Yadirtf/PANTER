# @panter/security-agent

Agente de pruebas de seguridad (DAST — _Dynamic Application Security Testing_) de PANTER. Ataca
una instancia viva de la API con payloads inertes, detecta vulnerabilidades de las clases más
comunes (OWASP API/Web Top 10) y produce un reporte accionable para corregirlas de inmediato.

> **Autorizado y acotado.** El agente solo ataca infraestructura de PANTER (localhost y
> `*.panter.workers.dev`). Cualquier otro host debe autorizarse con `--allow-host`. Por defecto
> corre en **modo seguro**: no inunda con peticiones ni dispara envíos reales de OTP/correo.

## Cómo se ejecuta

```bash
# Contra el dev local (wrangler dev en el puerto 8787)
pnpm --filter @panter/security-agent scan --target http://localhost:8787

# Contra staging, fallando el proceso si hay algo de severidad alta o crítica
pnpm --filter @panter/security-agent scan \
  --target https://panter-api-staging.panter.workers.dev \
  --fail-on high

# Reporte Markdown a un archivo (para pegar en un PR)
pnpm --filter @panter/security-agent scan --target http://localhost:8787 \
  --format markdown --output reporte.md
```

### Opciones

| Opción             | Descripción                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| `--target <url>`   | Objetivo (o variable `PANTER_TARGET`). Solo hosts de PANTER o `--allow-host`.                  |
| `--realtime <url>` | Worker panter-realtime (o `PANTER_REALTIME_TARGET`), para el escáner de rastreo (HU-501).      |
| `--allow-host <h>` | Autoriza un host extra (repetible).                                                            |
| `--token <jwt>`    | Access token para probar rutas autenticadas (o `PANTER_ACCESS_TOKEN`).                         |
| `--only <a,b>`     | Ejecuta solo estos escáneres por nombre.                                                       |
| `--format <fmt>`   | `console` (def.), `json`, `markdown`, `sarif`.                                                 |
| `--output <ruta>`  | Escribe el reporte en un archivo en vez de stdout.                                             |
| `--fail-on <sev>`  | Severidad mínima para salir con código 1: `info\|low\|medium\|high\|critical` (def. `medium`). |
| `--unsafe`         | Habilita pruebas con efectos (p. ej. ráfaga de rate limiting).                                 |
| `--quiet`          | Sin mensajes de progreso.                                                                      |

Códigos de salida: `0` sin hallazgos sobre el umbral · `1` hallazgos sobre el umbral · `2` error
de uso (objetivo inválido o host no autorizado).

## Qué ataca

Un escáner por clase de vulnerabilidad (`src/scanners/`, un archivo cada uno):

| Escáner             | Clase (OWASP/CWE)                           | Qué comprueba                                                                                    |
| ------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `security-headers`  | API8:2023 / Secure Headers                  | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS, fingerprint del servidor.  |
| `cors`              | API8:2023 / CWE-942                         | Reflejo de orígenes arbitrarios y comodín con credenciales.                                      |
| `auth-enforcement`  | API1/API5:2023 / CWE-285                    | Rutas protegidas accesibles sin token o con token forjado.                                       |
| `jwt-tampering`     | API2:2023 / CWE-347                         | `alg:none` y confusión de algoritmo RS256→HS256 (con la llave del JWKS).                         |
| `path-traversal`    | CWE-22                                      | Acceso fuera de la lista blanca de `/tiles`.                                                     |
| `injection`         | CWE-89 / API8:2023                          | Inyección SQL/NoSQL detectada por errores del motor en la respuesta.                             |
| `error-disclosure`  | CWE-209                                     | Trazas de pila, rutas del sistema o secretos filtrados en errores.                               |
| `http-methods`      | CWE-650                                     | Métodos peligrosos habilitados (TRACE).                                                          |
| `rate-limit`        | API4:2023 / CWE-307 (solo con `--unsafe`)   | Ausencia de límite de frecuencia en autenticación.                                               |
| `realtime-tracking` | API2/API8:2023 / CWE-306 (con `--realtime`) | panter-realtime: `/internal/drivers/nearby` sin clave interna y `/ws/driver` sin token (HU-501). |

## Cómo reporta

Cuatro formatos: `console` (resumen legible), `json` (resultado completo), `markdown` (para PR/issue)
y `sarif` (pestaña **Security → Code scanning** de GitHub). Cada hallazgo trae severidad, evidencia
reproducible (petición, esperado, observado), recomendación de corrección y referencias OWASP/CWE.

En CI corre el workflow [`security-agent.yml`](../.github/workflows/security-agent.yml): manual o
semanal contra staging, sube el SARIF a code scanning y guarda el Markdown como artefacto.

## Arquitectura

Responsabilidades separadas, sin archivos monolíticos:

```
src/
  core/            Núcleo agnóstico del transporte y del reporte
    finding.ts       Modelo de hallazgo y severidad
    target.ts        Objetivo + salvaguardas (allowlist de hosts, modo seguro)
    http.ts          Cliente HTTP con timeout y throttle, inyectable para pruebas
    scanner.ts       Contrato de un escáner
    engine.ts        Orquesta los escáneres y agrega los hallazgos
    report/          Reporteros: console, json, markdown, sarif
  scanners/        Un escáner por clase de vulnerabilidad + registro (index.ts)
  endpoints.ts     Mapa declarativo de la superficie de la API (único sitio)
  config.ts        Parseo de configuración (CLI/env)
  agent.ts         Ensamblado: config → reporte
  cli.ts           CLI (código de salida por umbral)
bin/
  security-agent.ts  Ejecutable (tsx)
```

### Añadir un escáner

1. Crea `src/scanners/mi-escaner.ts` que exporte un `Scanner` (`name`, `description`, `scan`).
2. Agrégalo a la lista de `src/scanners/index.ts`.
3. Añade su prueba en `src/scanners/scanners.test.ts` (servidor seguro sin hallazgos + servidor
   vulnerable con el hallazgo esperado).

## Pruebas

```bash
pnpm --filter @panter/security-agent test
```

Las pruebas usan servidores de prueba en memoria (`src/testing/`): un objetivo "seguro" contra el
que ningún escáner debe reportar nada, y objetivos "vulnerables" que reproducen cada debilidad.
