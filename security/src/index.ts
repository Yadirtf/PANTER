/** API pública del paquete, para usar el agente como biblioteca (p. ej. en pruebas de integración). */
export { runAgent, formatReport, type AgentRun, type RunAgentOptions } from './agent';
export { parseConfig, ConfigError, USAGE, type AgentConfig, type ReportFormat } from './config';
export {
  runScan,
  summarize,
  hasFindingAtOrAbove,
  type ScanResult,
  type ScanSummary,
} from './core/engine';
export {
  Severity,
  severityRank,
  meetsThreshold,
  makeFinding,
  type Finding,
  type Evidence,
} from './core/finding';
export { HttpProbe, type ProbeRequest, type ProbeResponse, type FetchLike } from './core/http';
export { Target, TargetError, isHostAllowed } from './core/target';
export type { Scanner, ScanContext } from './core/scanner';
export { ALL_SCANNERS, selectScanners } from './scanners';
export { PANTER_API_ENDPOINTS, type ApiEndpoint } from './endpoints';
