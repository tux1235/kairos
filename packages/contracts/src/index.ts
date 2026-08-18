import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export * from './types.js';

/** Repository path of the contracts package, resolved from both `src` and `dist`. */
const packageRoot = join(import.meta.dirname, '..');

export const SOLVER_SCHEMA_PATH = join(packageRoot, 'solver.schema.json');
export const OPENAPI_PATH = join(packageRoot, 'openapi.yaml');
export const FIXTURES_DIR = join(packageRoot, 'fixtures');

/** The solver contract, parsed. Consumers validate against this with their own JSON Schema library. */
export const solverSchema: Record<string, unknown> = JSON.parse(
  readFileSync(SOLVER_SCHEMA_PATH, 'utf8'),
) as Record<string, unknown>;

/** Bumped by hand whenever the schema changes. Pinned onto every job as `solver_version`. */
export const SOLVER_CONTRACT_VERSION = solverSchema['x-contract-version'] as string;

export function loadFixture<T>(name: string): T {
  return JSON.parse(readFileSync(join(FIXTURES_DIR, name), 'utf8')) as T;
}
