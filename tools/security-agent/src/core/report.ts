import type { Finding, Severity } from './types';
import { SEVERITY_WEIGHT } from './types';
import type { ProbeOutcome } from './runner';

export interface Report {
  findings: Finding[];
  countsBySeverity: Record<Severity, number>;
  /** Severidad más alta encontrada, o null si no hay hallazgos. */
  highest: Severity | null;
  errors: { probeId: string; error: string }[];
}

/** Consolida los resultados de los probes en un informe ordenado por severidad. */
export function buildReport(outcomes: ProbeOutcome[]): Report {
  const findings = outcomes
    .flatMap((o) => o.findings)
    .sort((a, b) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity]);

  const countsBySeverity: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  for (const f of findings) countsBySeverity[f.severity]++;

  const highest = findings.length
    ? findings.reduce<Severity>(
        (acc, f) => (SEVERITY_WEIGHT[f.severity] > SEVERITY_WEIGHT[acc] ? f.severity : acc),
        'info',
      )
    : null;

  const errors = outcomes
    .filter((o) => o.error)
    .map((o) => ({ probeId: o.probe.id, error: o.error as string }));

  return { findings, countsBySeverity, highest, errors };
}

const ICON: Record<Severity, string> = {
  critical: '🟥',
  high: '🟧',
  medium: '🟨',
  low: '🟦',
  info: '⬜',
};

/** Informe legible para la consola. */
export function formatReport(report: Report): string {
  const lines: string[] = ['', '== Informe del agente de seguridad PANTER ==', ''];

  if (report.findings.length === 0) {
    lines.push('✅ Sin hallazgos. Los controles probados se comportan como se espera.');
  } else {
    for (const f of report.findings) {
      lines.push(`${ICON[f.severity]} [${f.severity.toUpperCase()}] ${f.title}  (${f.probeId})`);
      lines.push(`   ${f.detail}`);
      if (f.evidence) lines.push(`   Evidencia: ${f.evidence}`);
      if (f.remediation) lines.push(`   Corrección: ${f.remediation}`);
      lines.push('');
    }
  }

  const c = report.countsBySeverity;
  lines.push(
    `Resumen: ${c.critical} críticas · ${c.high} altas · ${c.medium} medias · ${c.low} bajas · ${c.info} informativas.`,
  );
  if (report.errors.length) {
    lines.push('');
    lines.push('⚠️  Probes que no pudieron ejecutarse:');
    for (const e of report.errors) lines.push(`   - ${e.probeId}: ${e.error}`);
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Código de salida: distinto de 0 si hay hallazgos de severidad igual o superior al umbral, para
 * que el agente pueda cortar un pipeline de CI ("corregir de inmediato").
 */
export function exitCode(report: Report, failFrom: Severity): number {
  const threshold = SEVERITY_WEIGHT[failFrom];
  const triggers = report.findings.some((f) => SEVERITY_WEIGHT[f.severity] >= threshold);
  return triggers ? 1 : 0;
}
