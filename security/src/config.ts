/**
 * Configuración de una ejecución del agente, armada a partir de argumentos de línea de comandos y
 * variables de entorno. Separada del CLI para poder probar el parseo sin ejecutar nada.
 */
import { Severity, SEVERITY_ORDER } from './core/finding';

export type ReportFormat = 'console' | 'json' | 'markdown' | 'sarif';

export interface AgentConfig {
  readonly target: string;
  /** URL del Worker de tiempo real (panter-realtime), para los escáneres de rastreo (HU-501). */
  readonly realtimeTarget?: string;
  readonly allowHosts: readonly string[];
  readonly safeMode: boolean;
  readonly accessToken?: string;
  /** Escáneres a ejecutar por nombre (vacío = todos). */
  readonly only: readonly string[];
  readonly format: ReportFormat;
  /** Ruta de salida del reporte; si falta, se imprime por stdout. */
  readonly output?: string;
  /** Severidad mínima que hace que el proceso termine con código distinto de 0. */
  readonly failOn: Severity;
  readonly quiet: boolean;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const FORMATS: readonly ReportFormat[] = ['console', 'json', 'markdown', 'sarif'];

/** Parsea `argv` (sin `node` ni el script) y el entorno a una configuración validada. */
export function parseConfig(argv: readonly string[], env: NodeJS.ProcessEnv = {}): AgentConfig {
  const args = new Map<string, string>();
  const flags = new Set<string>();
  const allowHosts: string[] = [];
  const only: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    if (key === 'unsafe' || key === 'quiet') {
      flags.add(key);
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new ConfigError(`Falta el valor de --${key}`);
    }
    i += 1;
    if (key === 'allow-host') allowHosts.push(value);
    else if (key === 'only')
      only.push(
        ...value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      );
    else args.set(key, value);
  }

  const target = args.get('target') ?? env.PANTER_TARGET;
  if (!target) {
    throw new ConfigError(
      'Falta el objetivo. Usa --target <url> o la variable de entorno PANTER_TARGET.',
    );
  }

  const format = (args.get('format') ?? 'console') as ReportFormat;
  if (!FORMATS.includes(format)) {
    throw new ConfigError(`Formato inválido: ${format}. Opciones: ${FORMATS.join(', ')}`);
  }

  const failOn = (args.get('fail-on') ?? Severity.MEDIUM) as Severity;
  if (!SEVERITY_ORDER.includes(failOn)) {
    throw new ConfigError(`Severidad inválida en --fail-on: ${failOn}`);
  }

  return {
    target,
    realtimeTarget: args.get('realtime') ?? env.PANTER_REALTIME_TARGET,
    allowHosts,
    safeMode: !flags.has('unsafe'),
    accessToken: args.get('token') ?? env.PANTER_ACCESS_TOKEN,
    only,
    format,
    output: args.get('output'),
    failOn,
    quiet: flags.has('quiet'),
  };
}

export const USAGE = `Agente de seguridad de PANTER

Uso:
  security-agent --target <url> [opciones]

Opciones:
  --target <url>        Objetivo (o PANTER_TARGET). Solo hosts de PANTER o --allow-host.
  --realtime <url>      Worker panter-realtime (o PANTER_REALTIME_TARGET), para el rastreo (HU-501).
  --allow-host <host>   Autoriza un host extra (repetible).
  --token <jwt>         Access token para probar rutas autenticadas (o PANTER_ACCESS_TOKEN).
  --only <a,b>          Ejecuta solo estos escáneres (por nombre).
  --format <fmt>        console | json | markdown | sarif (por defecto console).
  --output <ruta>       Escribe el reporte en un archivo en vez de stdout.
  --fail-on <sev>       Severidad mínima para salir con error: info|low|medium|high|critical
                        (por defecto medium).
  --unsafe              Activa pruebas con efectos (p. ej. ráfagas de rate limiting).
  --quiet               Sin mensajes de progreso.
`;
