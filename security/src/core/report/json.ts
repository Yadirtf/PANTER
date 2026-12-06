/** Reporte en JSON: el `ScanResult` serializado, estable para consumir desde otras herramientas. */
import type { ScanResult } from '../engine';

export function toJson(result: ScanResult): string {
  return JSON.stringify(result, null, 2);
}
