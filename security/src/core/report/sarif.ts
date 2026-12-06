/**
 * Reporte SARIF 2.1.0: formato que GitHub entiende para mostrar hallazgos en la pestaña Security
 * (Code scanning). Cada tipo de hallazgo es una `rule`; cada ocurrencia, un `result`.
 */
import type { ScanResult } from '../engine';
import { type Severity } from '../finding';

/** SARIF solo distingue error/warning/note; se mapea desde la severidad del agente. */
function sarifLevel(severity: Severity): 'error' | 'warning' | 'note' {
  switch (severity) {
    case 'critical':
    case 'high':
      return 'error';
    case 'medium':
    case 'low':
      return 'warning';
    case 'info':
      return 'note';
  }
}

/** `security-severity` numérico (0–10) que usa GitHub para ordenar. */
function securityScore(severity: Severity): string {
  switch (severity) {
    case 'critical':
      return '9.5';
    case 'high':
      return '8.0';
    case 'medium':
      return '5.5';
    case 'low':
      return '3.0';
    case 'info':
      return '0.0';
  }
}

export function toSarif(result: ScanResult): string {
  const ruleIndex = new Map<string, number>();
  const rules: unknown[] = [];
  const results: unknown[] = [];

  for (const finding of result.findings) {
    if (!ruleIndex.has(finding.id)) {
      ruleIndex.set(finding.id, rules.length);
      rules.push({
        id: finding.id,
        name: finding.title,
        shortDescription: { text: finding.title },
        fullDescription: { text: finding.description },
        help: { text: finding.remediation },
        properties: {
          'security-severity': securityScore(finding.severity),
          tags: ['security', ...(finding.references ?? [])],
        },
      });
    }
    results.push({
      ruleId: finding.id,
      ruleIndex: ruleIndex.get(finding.id),
      level: sarifLevel(finding.severity),
      message: {
        text: `${finding.title}. ${finding.description} Corrección: ${finding.remediation}`,
      },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: `${result.target}${evidencePath(finding.evidence.request)}` },
          },
        },
      ],
      properties: {
        expected: finding.evidence.expected,
        observed: finding.evidence.observed,
      },
    });
  }

  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'panter-security-agent',
            informationUri: 'https://github.com/Yadirtf/PANTER',
            rules,
          },
        },
        results,
      },
    ],
  };
  return JSON.stringify(sarif, null, 2);
}

/** Extrae la ruta de una etiqueta `MÉTODO /ruta`. */
function evidencePath(request: string): string {
  const parts = request.split(' ');
  return parts[1] ?? '/';
}
