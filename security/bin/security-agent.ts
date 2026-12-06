#!/usr/bin/env node
/** Punto de entrada ejecutable del agente. Conecta el CLI con el proceso de Node. */
import { runCli } from '../src/cli';

const code = await runCli({
  argv: process.argv.slice(2),
  env: process.env,
  stdout: (text) => process.stdout.write(`${text}\n`),
  stderr: (text) => process.stderr.write(`${text}\n`),
});

process.exitCode = code;
