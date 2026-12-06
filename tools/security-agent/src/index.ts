#!/usr/bin/env node
import { createHttpClient } from './core/http';
import { buildReport, exitCode, formatReport } from './core/report';
import { runProbes } from './core/runner';
import type { Severity, Target } from './core/types';
import { ALL_PROBES } from './probes';

interface Args {
  api?: string;
  realtime?: string;
  realtimeWs?: string;
  passengerToken?: string;
  driverToken?: string;
  staffToken?: string;
  otpProbeEmail?: string;
  timeout: number;
  failFrom: Severity;
  json: boolean;
  help: boolean;
}

const FLAGS: Record<string, keyof Args> = {
  '--api': 'api',
  '--realtime': 'realtime',
  '--realtime-ws': 'realtimeWs',
  '--passenger-token': 'passengerToken',
  '--driver-token': 'driverToken',
  '--staff-token': 'staffToken',
  '--otp-probe-email': 'otpProbeEmail',
};

function parseArgs(argv: string[]): Args {
  const args: Args = { timeout: 8000, failFrom: 'high', json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--timeout') args.timeout = Number(argv[++i]);
    else if (arg === '--fail-from') args.failFrom = argv[++i] as Severity;
    else if (arg && FLAGS[arg]) (args[FLAGS[arg]] as string) = argv[++i] ?? '';
    else if (arg?.startsWith('--')) throw new Error(`Opción desconocida: ${arg}`);
  }
  return args;
}

const USAGE = `
Agente de seguridad de PANTER — ataca la API propia y reporta vulnerabilidades.

Uso:
  security-agent --api <url> [opciones]

Opciones:
  --api <url>              URL base de panter-api (obligatoria)
  --realtime <url>         URL base HTTP de panter-realtime (endpoint interno)
  --realtime-ws <wss://>   URL WebSocket de panter-realtime (/ws/driver)
  --passenger-token <jwt>  Token de pasajero para probar RBAC (eco OTP en staging)
  --driver-token <jwt>     Token de conductor para probar RBAC
  --staff-token <jwt>      Token de personal (DISPATCHER/ADMIN)
  --otp-probe-email <m>    Prueba ACTIVA del límite de OTP (ENVÍA correos reales)
  --timeout <ms>           Timeout por petición (por defecto 8000)
  --fail-from <sev>        Severidad mínima que hace salir con código 1 (por defecto high)
  --json                   Imprime el informe como JSON
  -h, --help               Esta ayuda

Solo para la infraestructura propia y autorizada.
`;

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (!args.api) {
    process.stderr.write('Falta --api <url>. Usa --help.\n');
    return 2;
  }

  const target: Target = {
    apiBaseUrl: args.api.replace(/\/$/, ''),
    ...(args.realtime ? { realtimeBaseUrl: args.realtime.replace(/\/$/, '') } : {}),
    ...(args.realtimeWs ? { realtimeWsUrl: args.realtimeWs.replace(/\/$/, '') } : {}),
    tokens: {
      ...(args.passengerToken ? { passenger: args.passengerToken } : {}),
      ...(args.driverToken ? { driver: args.driverToken } : {}),
      ...(args.staffToken ? { staff: args.staffToken } : {}),
    },
    ...(args.otpProbeEmail ? { otpProbeEmail: args.otpProbeEmail } : {}),
  };

  const http = createHttpClient(args.timeout);
  const outcomes = await runProbes(ALL_PROBES, { target, http, timeoutMs: args.timeout });
  const report = buildReport(outcomes);

  if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else process.stdout.write(formatReport(report));

  return exitCode(report, args.failFrom);
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    process.stderr.write(
      `Error del agente: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(2);
  });
