import type { Finding, Probe, ProbeContext } from './types';

export interface ProbeOutcome {
  probe: Probe;
  findings: Finding[];
  /** El probe no pudo ejecutarse (p. ej. el objetivo no respondió). */
  error?: string;
}

/**
 * Ejecuta los probes en secuencia (no en paralelo: así el objetivo no recibe una ráfaga que
 * parezca un ataque de denegación de servicio). Un probe que lanza no detiene al resto.
 */
export async function runProbes(probes: Probe[], ctx: ProbeContext): Promise<ProbeOutcome[]> {
  const outcomes: ProbeOutcome[] = [];
  for (const probe of probes) {
    try {
      const findings = await probe.run(ctx);
      outcomes.push({ probe, findings });
    } catch (error) {
      outcomes.push({
        probe,
        findings: [],
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return outcomes;
}
