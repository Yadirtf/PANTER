/**
 * Modelo de hallazgos del agente de seguridad. Un hallazgo es el resultado de un escáner: una
 * debilidad concreta, con evidencia reproducible y una recomendación de corrección. Es
 * independiente del transporte (HTTP) y de cómo se reporta (consola, JSON, Markdown, SARIF).
 */

/**
 * Severidad según impacto × facilidad de explotación. El agente falla la ejecución cuando hay un
 * hallazgo igual o por encima del umbral configurado (ver `engine.ts`).
 */
export const Severity = {
  INFO: 'info',
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
} as const;

export type Severity = (typeof Severity)[keyof typeof Severity];

/** Orden de severidad, de menor a mayor. Útil para comparar contra un umbral y para ordenar. */
export const SEVERITY_ORDER: readonly Severity[] = [
  Severity.INFO,
  Severity.LOW,
  Severity.MEDIUM,
  Severity.HIGH,
  Severity.CRITICAL,
];

/** Índice de una severidad en `SEVERITY_ORDER` (mayor = más grave). */
export function severityRank(severity: Severity): number {
  return SEVERITY_ORDER.indexOf(severity);
}

/** true si `severity` es igual o más grave que `threshold`. */
export function meetsThreshold(severity: Severity, threshold: Severity): boolean {
  return severityRank(severity) >= severityRank(threshold);
}

/** Evidencia reproducible de un hallazgo: la petición que lo provocó y lo observado. */
export interface Evidence {
  /** Método y ruta probados (sin el host, para no filtrar el objetivo en los reportes). */
  readonly request: string;
  /** Lo que se esperaba de un sistema seguro. */
  readonly expected: string;
  /** Lo que respondió el objetivo. */
  readonly observed: string;
}

export interface Finding {
  /** Identificador estable del tipo de hallazgo (p. ej. `missing-security-header`). */
  readonly id: string;
  /** Escáner que lo produjo. */
  readonly scanner: string;
  readonly severity: Severity;
  /** Título corto en español. */
  readonly title: string;
  /** Descripción del riesgo. */
  readonly description: string;
  /** Cómo corregirlo. */
  readonly remediation: string;
  readonly evidence: Evidence;
  /** Referencias OWASP/CWE. */
  readonly references?: readonly string[];
}

/** Crea un hallazgo validando que los campos obligatorios no estén vacíos. */
export function makeFinding(finding: Finding): Finding {
  for (const field of ['id', 'scanner', 'title', 'description', 'remediation'] as const) {
    if (!finding[field]?.trim()) {
      throw new Error(`Finding inválido: falta "${field}"`);
    }
  }
  return finding;
}
