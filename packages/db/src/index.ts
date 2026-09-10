import { readdirSync } from 'node:fs';
import { join } from 'node:path';

export * from './seed.js';
export * from './event-store.js';
export * from './in-memory-event-store.js';
export * from './supabase-event-store.js';
export * from './user-store.js';
export * from './in-memory-user-store.js';

const packageRoot = join(import.meta.dirname, '..');

export const MIGRATIONS_DIR = join(packageRoot, 'migrations');

/** Migration filenames in apply order. */
export function listMigrations(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort();
}
