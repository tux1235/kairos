import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIGRATIONS_DIR, listMigrations } from './migrations-dir.js';

/**
 * #75: nothing recorded which migrations had reached the live database, so all three of
 * `0001`-`0003` sat on `main` for over a week believed applied while the database had no tables
 * at all. This is the fix — a tracking table plus a runner that can report drift and apply
 * migrations transactionally, so "merged" and "deployed" stop being confused with each other.
 *
 * Deliberately outside the numbered migration sequence (CLAUDE.md §2, `packages/db/migrations`
 * is frozen and needs three-way sign-off): `ensureMigrationsTable` creates
 * `schema_migrations` itself, on first use, so this change touches no frozen surface.
 */

export const SCHEMA_MIGRATIONS_TABLE = 'schema_migrations';

/** The minimal slice of a Postgres client this module needs — real usage is `pg`'s `Client`
 * (see `pg-client.ts`); tests use an in-memory double instead of a live database. */
export interface MigrationClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

export interface DriftReport {
  /** On disk (`packages/db/migrations`), in apply order. */
  onDisk: string[];
  /** Recorded in `schema_migrations`. */
  applied: string[];
  /** On disk but not yet applied — what `apply` would run, in order. */
  pending: string[];
  /** Applied but no longer on disk — a migration file that was removed or renamed after it
   * shipped. Never expected in normal operation; surfaced rather than ignored. */
  appliedButMissing: string[];
}

export async function ensureMigrationsTable(client: MigrationClient): Promise<void> {
  await client.query(`
    create table if not exists ${SCHEMA_MIGRATIONS_TABLE} (
      filename text primary key,
      applied_at timestamptz not null default now()
    )
  `);
  // #266: Supabase exposes every `public` table through PostgREST and the anon key ships in every
  // bundle, so without these anyone could insert or delete rows and make `migrate:status` lie.
  // The runner connects as the table's owner, which RLS does not restrict, so no policy is needed.
  // Both statements are idempotent; the revoke is guarded because a plain Postgres (a local
  // database, CI) has no `anon`/`authenticated` roles.
  await client.query(`alter table ${SCHEMA_MIGRATIONS_TABLE} enable row level security`);
  await client.query(`
    do $$
    begin
      if exists (select 1 from pg_roles where rolname = 'anon') then
        revoke all on ${SCHEMA_MIGRATIONS_TABLE} from anon;
      end if;
      if exists (select 1 from pg_roles where rolname = 'authenticated') then
        revoke all on ${SCHEMA_MIGRATIONS_TABLE} from authenticated;
      end if;
    end
    $$
  `);
}

export async function getAppliedMigrations(client: MigrationClient): Promise<string[]> {
  const result = await client.query(
    `select filename from ${SCHEMA_MIGRATIONS_TABLE} order by filename`,
  );
  return result.rows.map((row) => String(row.filename));
}

/** Read-only: safe to run against production, needs no write access (#75's manual-verify step). */
export async function getDrift(client: MigrationClient): Promise<DriftReport> {
  await ensureMigrationsTable(client);
  const onDisk = listMigrations();
  const applied = await getAppliedMigrations(client);
  const appliedSet = new Set(applied);
  const onDiskSet = new Set(onDisk);
  return {
    onDisk,
    applied,
    pending: onDisk.filter((name) => !appliedSet.has(name)),
    appliedButMissing: applied.filter((name) => !onDiskSet.has(name)),
  };
}

/**
 * Applies every pending migration in order. Each migration's SQL and its `schema_migrations`
 * row are written in the same transaction, so a migration that fails partway leaves neither
 * behind (#75's acceptance criterion: "an apply that half-succeeds records nothing"). Stops at
 * the first failure rather than skipping ahead, since a later migration may depend on the one
 * that failed.
 */
export async function applyPendingMigrations(client: MigrationClient): Promise<string[]> {
  await ensureMigrationsTable(client);
  const { pending } = await getDrift(client);
  const applied: string[] = [];

  for (const filename of pending) {
    const sql = readFileSync(join(MIGRATIONS_DIR, filename), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query(`insert into ${SCHEMA_MIGRATIONS_TABLE} (filename) values ($1)`, [
        filename,
      ]);
      await client.query('commit');
      applied.push(filename);
    } catch (error) {
      await client.query('rollback');
      throw new Error(`migration ${filename} failed and was rolled back: ${String(error)}`, {
        cause: error,
      });
    }
  }

  return applied;
}

/**
 * Records migrations as applied without running their SQL — for a migration already known to
 * be live by other means (SQL pasted by hand before this runner existed, as `0001`-`0003` were
 * on 2026-09-10). Never runs the file's SQL; only ever call this for a migration already
 * verified live.
 */
export async function backfillMigrations(
  client: MigrationClient,
  filenames: string[],
): Promise<void> {
  await ensureMigrationsTable(client);
  for (const filename of filenames) {
    await client.query(
      `insert into ${SCHEMA_MIGRATIONS_TABLE} (filename) values ($1) on conflict (filename) do nothing`,
      [filename],
    );
  }
}
