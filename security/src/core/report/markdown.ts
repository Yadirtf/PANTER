/**
 * Reporte en Markdown: un resumen y una sección por hallazgo. Pensado para pegar en un PR o un
 * issue de GitHub.
 */
import type { ScanResult } from '../engine';
import { SEVERITY_ORDER, type Severity } from '../finding';

const SEVERITY_LABEL: Record<Severity, string> = {
  critical: '🔴 Crítico',
  high: '🟠 Alto',
  medium: '🟡 Medio',
  low: '🔵 Bajo',
  info: '⚪ Informativo',
};

export function toMarkdown(result: ScanResult): string {
  const lines: string[] = [];
  lines.push('# Reporte del agente de seguridad de PANTER', '');
  lines.push(`- **Objetivo:** \`${result.target}\``);
  lines.push(`- **Inicio:** ${result.startedAt}`);
  lines.push(`- **Fin:** ${result.finishedAt}`);
  lines.push(`- **Hallazgos:** ${result.summary.total}`, '');

  lines.push('## Resumen por severidad', '');
  lines.push('| Severidad | Cantidad |', '| --- | --- |');
  for (const severity of [...SEVERITY_ORDER].reverse()) {
    lines.push(`| ${SEVERITY_LABEL[severity]} | ${result.summary.bySeverity[severity]} |`);
  }
  lines.push('');

  if (result.findings.length === 0) {
    lines.push('✅ No se encontraron vulnerabilidades con los escáneres actuales.', '');
  } else {
    lines.push('## Hallazgos', '');
    result.findings.forEach((finding, index) => {
      lines.push(`### ${index + 1}. ${SEVERITY_LABEL[finding.severity]} — ${finding.title}`, '');
      lines.push(`- **ID:** \`${finding.id}\` · **Escáner:** \`${finding.scanner}\``);
      lines.push(`- **Riesgo:** ${finding.description}`);
      lines.push(`- **Corrección:** ${finding.remediation}`, '');
      lines.push('**Evidencia:**', '');
      lines.push('```');
      lines.push(`Petición:  ${finding.evidence.request}`);
      lines.push(`Esperado:  ${finding.evidence.expected}`);
      lines.push(`Observado: ${finding.evidence.observed}`);
      lines.push('```', '');
      if (finding.references?.length) {
        lines.push(`Referencias: ${finding.references.join(', ')}`, '');
      }
    });
  }

  if (result.errors.length > 0) {
    lines.push('## Escáneres con error', '');
    for (const error of result.errors) {
      lines.push(`- \`${error.scanner}\`: ${error.message}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
