import { describe, expect, it } from 'vitest';
import { runCli, type CliIo } from './cli';

function io(
  argv: string[],
  overrides: Partial<CliIo> = {},
): { io: CliIo; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      argv,
      env: {},
      stdout: (t) => out.push(t),
      stderr: (t) => err.push(t),
      ...overrides,
    },
  };
}

describe('runCli', () => {
  it('imprime ayuda y sale 0', async () => {
    const { io: cio, out } = io(['--help']);
    expect(await runCli(cio)).toBe(0);
    expect(out.join('\n')).toContain('Agente de seguridad de PANTER');
  });

  it('devuelve 2 ante error de configuración', async () => {
    const { io: cio, err } = io([]);
    expect(await runCli(cio)).toBe(2);
    expect(err.join('\n')).toContain('Error de configuración');
  });

  it('devuelve 2 ante un host no autorizado', async () => {
    const { io: cio, err } = io(['--target', 'https://evil.example.com']);
    expect(await runCli(cio)).toBe(2);
    expect(err.join('\n')).toContain('Objetivo rechazado');
  });

  it('escribe el reporte a un archivo cuando se pide --output', async () => {
    const written: Record<string, string> = {};
    const { io: cio } = io(
      ['--target', 'http://localhost', '--format', 'json', '--output', 'r.json', '--quiet'],
      { writeFileImpl: async (path, data) => void (written[path] = data) },
    );
    // Sin red real: fetch fallará, pero el agente no lanza (HttpProbe captura el error de red) y
    // produce un reporte vacío que se escribe igualmente.
    const code = await runCli(cio);
    expect(code).toBe(0);
    expect(written['r.json']).toBeDefined();
  });
});
