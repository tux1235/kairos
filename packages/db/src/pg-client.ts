import pg from 'pg';
import type { MigrationClient } from './migration-runner.js';

/**
 * Wraps a real `pg.Client` as a `MigrationClient`. Kept out of `index.ts`'s exports so importing
 * `@kairos/db` never pulls in `pg` — only `migrate-cli.ts` (a standalone entry point, run from
 * `dist/`, not through the package's public API) needs this.
 */
export async function connect(
  databaseUrl: string,
): Promise<MigrationClient & { end(): Promise<void> }> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  return {
    query: (sql, params) => client.query(sql, params),
    end: () => client.end(),
  };
}
