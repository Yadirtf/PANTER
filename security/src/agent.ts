/**
 * Ensamblado del agente: de una `AgentConfig` a un reporte. Construye el objetivo, el cliente
 * HTTP y los escáneres, ejecuta el motor y formatea el resultado. Es la frontera entre la
 * configuración (CLI/env) y el núcleo.
 */
import { type AgentConfig, type ReportFormat } from './config';
import { hasFindingAtOrAbove, runScan, type ScanResult } from './core/engine';
import { HttpProbe, type FetchLike } from './core/http';
import type { RealtimeAccess } from './core/scanner';
import { toConsole } from './core/report/console';
import { toJson } from './core/report/json';
import { toMarkdown } from './core/report/markdown';
import { toSarif } from './core/report/sarif';
import { Target } from './core/target';
import { selectScanners } from './scanners';

export interface RunAgentOptions {
  /** `fetch` inyectable (pruebas). */
  readonly fetchImpl?: FetchLike;
  /** Apertura de WebSocket inyectable (pruebas del escáner de rastreo). */
  readonly openSocket?: (url: string, protocols?: string[]) => Promise<'open' | 'rejected'>;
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
  const realtime = buildRealtimeAccess(config, options);

  const result = await runScan({
    target,
    http,
    scanners,
    ...(realtime ? { realtime } : {}),
    log: config.quiet ? () => {} : options.log,
    now: options.now,
  });

  return {
    result,
    report: formatReport(result, config.format),
    failed: hasFindingAtOrAbove(result, config.failOn),
  };
}

/**
 * Construye el acceso al Worker de tiempo real a partir de `--realtime`. Reutiliza las mismas
 * salvaguardas de host que el objetivo principal y abre WebSockets con el `WebSocket` global.
 */
function buildRealtimeAccess(
  config: AgentConfig,
  options: RunAgentOptions,
): RealtimeAccess | undefined {
  if (!config.realtimeTarget) return undefined;
  const target = Target.create({
    baseUrl: config.realtimeTarget,
    allowHosts: config.allowHosts,
    safeMode: config.safeMode,
  });
  const http = new HttpProbe(target, { fetchImpl: options.fetchImpl });
  const wsUrl = target.baseUrl.replace(/^http/, 'ws');
  return { http, wsUrl, openSocket: options.openSocket ?? defaultOpenSocket };
}

/** Abre un WebSocket real y resuelve si el handshake se completó o fue rechazado. */
function defaultOpenSocket(url: string, protocols?: string[]): Promise<'open' | 'rejected'> {
  return new Promise((resolve) => {
    if (typeof WebSocket === 'undefined') {
      resolve('rejected');
      return;
    }
    let settled = false;
    const finish = (r: 'open' | 'rejected') => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
    let ws: WebSocket;
    try {
      ws = protocols ? new WebSocket(url, protocols) : new WebSocket(url);
    } catch {
      finish('rejected');
      return;
    }
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        /* noop */
      }
      finish('rejected');
    }, 8000);
    const close = (r: 'open' | 'rejected') => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* noop */
      }
      finish(r);
    };
    ws.addEventListener('open', () => close('open'));
    ws.addEventListener('error', () => close('rejected'));
    ws.addEventListener('close', () => finish('rejected'));
  });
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
