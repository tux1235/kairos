#!/usr/bin/env node
/**
 * Bridges the Python solver into the pnpm/Turborepo world so that `pnpm dev`, `pnpm test` and
 * `pnpm lint` cover all four services with one command (the P0 exit criterion).
 *
 * Resolves the venv interpreter itself because its path differs by platform
 * (.venv/Scripts on Windows, .venv/bin elsewhere) and a hardcoded one breaks half the team.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serviceDir = dirname(dirname(fileURLToPath(import.meta.url)));
const venvDir = join(serviceDir, '.venv');
const isWindows = process.platform === 'win32';
const venvPython = join(
  venvDir,
  isWindows ? 'Scripts' : 'bin',
  isWindows ? 'python.exe' : 'python',
);

function run(command, args, { optional = false } = {}) {
  const result = spawnSync(command, args, { cwd: serviceDir, stdio: 'inherit', shell: false });
  if (result.error) {
    if (optional) return false;
    console.error(`\nFailed to run ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0 && !optional) process.exit(result.status ?? 1);
  return result.status === 0;
}

function findSystemPython() {
  for (const candidate of isWindows ? ['python', 'py'] : ['python3', 'python']) {
    const probe = spawnSync(candidate, ['--version'], { stdio: 'ignore', shell: false });
    if (!probe.error && probe.status === 0) return candidate;
  }
  console.error(
    '\nPython 3.11+ was not found on PATH. Install it, then run `pnpm solver:setup`.\n' +
      'The solver service is the only part of the monorepo that is not JavaScript.',
  );
  process.exit(1);
}

function setup() {
  if (!existsSync(venvPython)) {
    console.log('Creating solver virtualenv…');
    run(findSystemPython(), ['-m', 'venv', '.venv']);
  }
  run(venvPython, ['-m', 'pip', 'install', '--quiet', '--upgrade', 'pip']);
  run(venvPython, ['-m', 'pip', 'install', '--quiet', '-e', '.[dev]']);
  console.log('Solver environment ready.');
}

function ensureSetup() {
  if (!existsSync(venvPython)) {
    console.log('Solver virtualenv missing — creating it first.');
    setup();
  }
}

const task = process.argv[2];

switch (task) {
  case 'setup':
    setup();
    break;
  case 'dev':
    ensureSetup();
    run(venvPython, [
      '-m',
      'uvicorn',
      'app.main:app',
      '--host',
      '127.0.0.1',
      '--port',
      '8000',
      '--reload',
    ]);
    break;
  case 'test':
    ensureSetup();
    run(venvPython, ['-m', 'pytest', '-q']);
    break;
  case 'bench':
    ensureSetup();
    run(venvPython, ['-m', 'pytest', '-q', '-m', 'benchmark']);
    break;
  case 'lint':
    ensureSetup();
    run(venvPython, ['-m', 'ruff', 'check', '.']);
    break;
  default:
    console.error(`Unknown task: ${task}. Expected one of: setup, dev, test, bench, lint.`);
    process.exit(1);
}
