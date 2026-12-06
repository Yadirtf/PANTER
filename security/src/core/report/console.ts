/** Reporte para la terminal: resumen y una línea por hallazgo, con color opcional. */
import type { ScanResult } from '../engine';
import { SEVERITY_ORDER, type Severity } from '../finding';

const COLORS: Record<Severity, string> = {
  critical: '\x1b[41m\x1b[37m',
  high: '\x1b[31m',
  medium: '\x1b[33m',
  low: '\x1b[36m',
  info: '\x1b[90m',
};
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

export interface ConsoleOptions {
  /** Añade códigos de color ANSI (por defecto según TTY). */
  color?: boolean;
}

export function toConsole(result: ScanResult, options: ConsoleOptions = {}): string {
  const color = options.color ?? false;
  const paint = (text: string, severity: Severity) =>
    color ? `${COLORS[severity]}${text}${RESET}` : text;
  const bold = (text: string) => (color ? `${BOLD}${text}${RESET}` : text);

  const lines: string[] = [];
  lines.push(bold(`Agente de seguridad de PANTER — ${result.target}`));
  lines.push('');

  for (const severity of [...SEVERITY_ORDER].reverse()) {
    const count = result.summary.bySeverity[severity];
    if (count > 0) lines.push(paint(`  ${severity.toUpperCase().padEnd(8)} ${count}`, severity));
  }
  lines.push('');

  if (result.findings.length === 0) {
    lines.push('  ✅ Sin hallazgos.');
  } else {
    for (const finding of result.findings) {
      lines.push(
        `  ${paint(`[${finding.severity.toUpperCase()}]`, finding.severity)} ${finding.title}`,
      );
      lines.push(`      ${finding.evidence.request} → ${finding.evidence.observed}`);
      lines.push(`      ↳ ${finding.remediation}`);
    }
  }

  if (result.errors.length > 0) {
    lines.push('');
    lines.push('  Escáneres con error:');
    for (const error of result.errors) lines.push(`    - ${error.scanner}: ${error.message}`);
  }

  return lines.join('\n');
}
