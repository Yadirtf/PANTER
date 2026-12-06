/**
 * CLI del agente. Parsea la configuración, ejecuta el agente, escribe el reporte y sale con un
 * código según el umbral `--fail-on` (para que un pipeline de CI falle ante vulnerabilidades).
 */
import { writeFile } from 'node:fs/promises';
import { runAgent } from './agent';
import { ConfigError, parseConfig, USAGE } from './config';
import { TargetError } from './core/target';

export interface CliIo {
  readonly argv: readonly string[];
  readonly env: NodeJS.ProcessEnv;
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly writeFileImpl?: (path: string, data: string) => Promise<void>;
}

/** Ejecuta el CLI y devuelve el código de salida (0 ok, 1 hallazgos, 2 error de uso). */
export async function runCli(io: CliIo): Promise<number> {
  if (io.argv.includes('--help') || io.argv.includes('-h')) {
    io.stdout(USAGE);
    return 0;
  }

  let config;
  try {
    config = parseConfig(io.argv, io.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      io.stderr(`Error de configuración: ${error.message}\n\n${USAGE}`);
      return 2;
    }
    throw error;
  }

  try {
    const run = await runAgent(config, {
      log: config.quiet ? undefined : (message) => io.stderr(message),
    });

    if (config.output) {
      const write = io.writeFileImpl ?? ((path, data) => writeFile(path, data, 'utf8'));
      await write(config.output, run.report);
      io.stderr(`Reporte escrito en ${config.output}`);
    } else {
      io.stdout(run.report);
    }

    if (run.failed) {
      io.stderr(
        `\nSe encontraron hallazgos con severidad ≥ ${config.failOn}. ` +
          'Revisa el reporte y corrige antes de desplegar.',
      );
      return 1;
    }
    return 0;
  } catch (error) {
    if (error instanceof TargetError) {
      io.stderr(`Objetivo rechazado: ${error.message}`);
      return 2;
    }
    io.stderr(`Error inesperado: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
