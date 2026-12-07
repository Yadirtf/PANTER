/**
 * Motor del agente: ejecuta los escáneres registrados contra un objetivo, agrega los hallazgos y
 * calcula un resumen. Aísla el fallo de un escáner (se registra como error y no detiene al resto)
 * y ordena los hallazgos por severidad.
 */
import { type Finding, type Severity, meetsThreshold, severityRank } from './finding';
import type { HttpProbe } from './http';
import type { RealtimeAccess, ScanContext, Scanner } from './scanner';
import type { Target } from './target';
import { PANTER_API_ENDPOINTS, type ApiEndpoint } from '../endpoints';

export interface ScanError {
  readonly scanner: string;
  readonly message: string;
}

export interface ScanSummary {
  readonly total: number;
  /** Conteo por severidad. */
  readonly bySeverity: Record<Severity, number>;
  /** Severidad más alta encontrada, o null si no hubo hallazgos. */
  readonly highest: Severity | null;
}

export interface ScanResult {
  readonly target: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly findings: readonly Finding[];
  readonly errors: readonly ScanError[];
  readonly summary: ScanSummary;
}

export interface EngineOptions {
  readonly target: Target;
  readonly http: HttpProbe;
  readonly scanners: readonly Scanner[];
  readonly endpoints?: readonly ApiEndpoint[];
  readonly realtime?: RealtimeAccess;
  readonly log?: (message: string) => void;
  readonly now?: () => Date;
}

/** Ejecuta todos los escáneres y devuelve un resultado agregado. */
export async function runScan(options: EngineOptions): Promise<ScanResult> {
  const log = options.log ?? (() => {});
  const now = options.now ?? (() => new Date());
  const ctx: ScanContext = {
    target: options.target,
    http: options.http,
    endpoints: options.endpoints ?? PANTER_API_ENDPOINTS,
    ...(options.realtime ? { realtime: options.realtime } : {}),
    log,
  };

  const startedAt = now().toISOString();
  const findings: Finding[] = [];
  const errors: ScanError[] = [];

  for (const scanner of options.scanners) {
    log(`▶ ${scanner.name}: ${scanner.description}`);
    try {
      const result = await scanner.scan(ctx);
      findings.push(...result);
      log(`  ${result.length} hallazgo(s)`);
    } catch (error) {
      errors.push({
        scanner: scanner.name,
        message: error instanceof Error ? error.message : String(error),
      });
      log(`  error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  findings.sort((a, b) => severityRank(b.severity) - severityRank(a.severity));

  return {
    target: options.target.baseUrl,
    startedAt,
    finishedAt: now().toISOString(),
    findings,
    errors,
    summary: summarize(findings),
  };
}

/** Resumen por severidad de una lista de hallazgos. */
export function summarize(findings: readonly Finding[]): ScanSummary {
  const bySeverity: Record<Severity, number> = {
    info: 0,
    low: 0,
    medium: 0,
    high: 0,
    critical: 0,
  };
  let highest: Severity | null = null;
  for (const finding of findings) {
    bySeverity[finding.severity] += 1;
    if (!highest || severityRank(finding.severity) > severityRank(highest)) {
      highest = finding.severity;
    }
  }
  return { total: findings.length, bySeverity, highest };
}

/** true si algún hallazgo alcanza o supera el umbral (para el código de salida del CLI). */
export function hasFindingAtOrAbove(result: ScanResult, threshold: Severity): boolean {
  return result.findings.some((f) => meetsThreshold(f.severity, threshold));
}
