/**
 * Ensamblado del agente: de una `AgentConfig` a un reporte. Construye el objetivo, el cliente
 * HTTP y los escáneres, ejecuta el motor y formatea el resultado. Es la frontera entre la
 * configuración (CLI/env) y el núcleo.
 */
import { type AgentConfig, type ReportFormat } from './config';
import { hasFindingAtOrAbove, runScan, type ScanResult } from './core/engine';
import { HttpProbe, type FetchLike } from './core/http';
import { toConsole } from './core/report/console';
import { toJson } from './core/report/json';
import { toMarkdown } from './core/report/markdown';
import { toSarif } from './core/report/sarif';
import { Target } from './core/target';
import { selectScanners } from './scanners';

export interface RunAgentOptions {
  /** `fetch` inyectable (pruebas). */
  readonly fetchImpl?: FetchLike;
  readonly log?: (message: string) => void;
  readonly now?: () => Date;
}

export interface AgentRun {
  readonly result: ScanResult;
  /** Reporte ya formateado según `config.format`. */
  readonly report: string;
  /** true si hay al menos un hallazgo que alcanza `config.failOn`. */
  readonly failed: boolean;
}

/** Ejecuta el agente completo y devuelve el resultado, el reporte y si debe fallar el proceso. */
export async function runAgent(
  config: AgentConfig,
  options: RunAgentOptions = {},
): Promise<AgentRun> {
  const target = Target.create({
    baseUrl: config.target,
    allowHosts: config.allowHosts,
    safeMode: config.safeMode,
    accessToken: config.accessToken,
  });

  const http = new HttpProbe(target, { fetchImpl: options.fetchImpl });
  const scanners = selectScanners(config.only);

  const result = await runScan({
    target,
    http,
    scanners,
    log: config.quiet ? () => {} : options.log,
    now: options.now,
  });

  return {
    result,
    report: formatReport(result, config.format),
    failed: hasFindingAtOrAbove(result, config.failOn),
  };
}

export function formatReport(result: ScanResult, format: ReportFormat): string {
  switch (format) {
    case 'json':
      return toJson(result);
    case 'markdown':
      return toMarkdown(result);
    case 'sarif':
      return toSarif(result);
    case 'console':
      return toConsole(result, { color: false });
  }
}
