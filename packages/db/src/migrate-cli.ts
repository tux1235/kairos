import { connect } from './pg-client.js';
import { applyPendingMigrations, backfillMigrations, getDrift } from './migration-runner.js';

/**
 * #75's CLI: `packages/db/migrations` used to be applied by pasting SQL into the Supabase SQL
 * Editor by hand, with nothing recording whether that happened. Run from the built package
 * (`pnpm --filter @kairos/db build` first):
 *
 *   DATABASE_URL=postgresql://... node dist/migrate-cli.js status [--check]
 *   DATABASE_URL=postgresql://... node dist/migrate-cli.js apply
 *   DATABASE_URL=postgresql://... node dist/migrate-cli.js backfill 0001_init.sql ...
 *
 * `status` is read-only and safe against production. `--check` exits 1 when there is drift,
 * for a CI step; plain `status` always exits 0 so a human can read the report either way.
 */

function printDrift(drift: Awaited<ReturnType<typeof getDrift>>): void {
  console.log(`on disk:   ${drift.onDisk.join(', ') || '(none)'}`);
  console.log(`applied:   ${drift.applied.join(', ') || '(none)'}`);
  console.log(`pending:   ${drift.pending.join(', ') || '(none)'}`);
  if (drift.appliedButMissing.length > 0) {
    console.log(`⚠️  applied but missing on disk: ${drift.appliedButMissing.join(', ')}`);
  }
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error(
      'DATABASE_URL is required (a direct Postgres connection string, not the Supabase REST URL/anon key).',
    );
    process.exitCode = 1;
    return;
  }

  const client = await connect(databaseUrl);
  try {
    if (command === 'status') {
      const drift = await getDrift(client);
      printDrift(drift);
      if (rest.includes('--check') && drift.pending.length > 0) {
        console.error(
          `\n${drift.pending.length} migration(s) on main are not applied to this environment.`,
        );
        process.exitCode = 1;
      }
      return;
    }

    if (command === 'apply') {
      const applied = await applyPendingMigrations(client);
      console.log(applied.length > 0 ? `applied: ${applied.join(', ')}` : 'nothing to apply');
      return;
    }

    if (command === 'backfill') {
      if (rest.length === 0) {
        console.error('backfill needs at least one migration filename');
        process.exitCode = 1;
        return;
      }
      await backfillMigrations(client, rest);
      console.log(`recorded as already applied: ${rest.join(', ')}`);
      return;
    }

    console.error(`Unknown command: ${String(command)}. Use status, apply, or backfill.`);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
