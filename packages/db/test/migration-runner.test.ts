import { describe, expect, it, vi } from 'vitest';
import { listMigrations } from '../src/migrations-dir.js';
import {
  applyPendingMigrations,
  backfillMigrations,
  ensureMigrationsTable,
  getDrift,
  type MigrationClient,
} from '../src/migration-runner.js';

/**
 * A `schema_migrations` double, in memory. Real DDL execution is `pg`'s job (`pg-client.ts`),
 * untested here — this covers the sequencing and bookkeeping the runner is responsible for:
 * what counts as pending, what a failed migration leaves behind, and that a backfill never runs
 * a migration's SQL.
 */
function makeFakeClient(options: { failOn?: string } = {}): MigrationClient & {
  appliedRows: string[];
  queries: string[];
} {
  const applied = new Set<string>();
  const queries: string[] = [];
  let pendingInsert: string | undefined;

  return {
    queries,
    get appliedRows() {
      return [...applied].sort();
    },
    async query(sql: string, params?: unknown[]) {
      queries.push(sql.trim().split('\n')[0]!.trim());
      const normalized = sql.trim().toLowerCase();

      if (normalized === 'begin') {
        pendingInsert = undefined;
        return { rows: [] };
      }
      if (normalized === 'commit') {
        if (pendingInsert) applied.add(pendingInsert);
        pendingInsert = undefined;
        return { rows: [] };
      }
      if (normalized === 'rollback') {
        pendingInsert = undefined;
        return { rows: [] };
      }
      if (normalized.startsWith('create table if not exists schema_migrations')) {
        return { rows: [] };
      }
      if (normalized.startsWith('select filename from schema_migrations')) {
        return { rows: [...applied].sort().map((filename) => ({ filename })) };
      }
      if (normalized.startsWith('insert into schema_migrations')) {
        const filename = String(params?.[0]);
        if (normalized.includes('on conflict')) {
          applied.add(filename); // backfill: not inside a begin/commit pair
        } else {
          pendingInsert = filename;
        }
        return { rows: [] };
      }
      // A migration file's own SQL.
      if (options.failOn && sql.includes(options.failOn)) {
        throw new Error(`simulated failure applying ${options.failOn}`);
      }
      return { rows: [] };
    },
  };
}

describe('getDrift', () => {
  it('reports every on-disk migration as pending against an empty database', async () => {
    const client = makeFakeClient();
    const drift = await getDrift(client);
    expect(drift.onDisk).toEqual(listMigrations());
    expect(drift.applied).toEqual([]);
    expect(drift.pending).toEqual(listMigrations());
    expect(drift.appliedButMissing).toEqual([]);
  });

  it('reports no drift once every on-disk migration has been backfilled', async () => {
    const client = makeFakeClient();
    await backfillMigrations(client, listMigrations());
    const drift = await getDrift(client);
    expect(drift.pending).toEqual([]);
    expect(drift.applied).toEqual(listMigrations());
  });

  it('names a migration recorded as applied that no longer exists on disk', async () => {
    const client = makeFakeClient();
    await backfillMigrations(client, ['0001_init.sql', '0099_ghost.sql']);
    const drift = await getDrift(client);
    expect(drift.appliedButMissing).toEqual(['0099_ghost.sql']);
    expect(drift.pending).toEqual(listMigrations().filter((name) => name !== '0001_init.sql'));
  });
});

describe('applyPendingMigrations', () => {
  it('applies every pending migration in order and records each one', async () => {
    const client = makeFakeClient();
    const applied = await applyPendingMigrations(client);
    expect(applied).toEqual(listMigrations());
    expect(client.appliedRows).toEqual(listMigrations());
  });

  it('wraps each migration in begin/commit — its own transaction, not one shared transaction', async () => {
    const client = makeFakeClient();
    await applyPendingMigrations(client);
    const begins = client.queries.filter((q) => q.toLowerCase() === 'begin').length;
    const commits = client.queries.filter((q) => q.toLowerCase() === 'commit').length;
    expect(begins).toBe(listMigrations().length);
    expect(commits).toBe(listMigrations().length);
  });

  it('is idempotent: a second run applies nothing once everything is applied', async () => {
    const client = makeFakeClient();
    await applyPendingMigrations(client);
    const secondRun = await applyPendingMigrations(client);
    expect(secondRun).toEqual([]);
  });

  it('rolls back and stops at the first failure, recording nothing for it or anything after', async () => {
    // Matches 0003_participant_rsvp_trigger.sql's own header comment, so this fails whichever
    // migration that file happens to be without hard-coding a position in the sequence.
    const client = makeFakeClient({ failOn: 'closes the column-level gap' });
    await expect(applyPendingMigrations(client)).rejects.toThrow(/rolled back/);
    // Whatever came before the failing migration is recorded; the failing one and anything after
    // it are not.
    const failingIndex = listMigrations().findIndex(
      (name) => name === '0003_participant_rsvp_trigger.sql',
    );
    expect(client.appliedRows).toEqual(listMigrations().slice(0, failingIndex).sort());
  });
});

describe('ensureMigrationsTable (#266)', () => {
  // Supabase exposes every `public` table through PostgREST, and the anon key ships in every
  // client bundle — so a tracking table created without RLS is editable by anyone.
  it('enables RLS on schema_migrations and revokes anon and authenticated', async () => {
    const client = makeFakeClient();
    const querySpy = vi.spyOn(client, 'query');
    await ensureMigrationsTable(client);

    const sentSql = querySpy.mock.calls.map(([sql]) => sql.toLowerCase().replace(/\s+/g, ' '));
    expect(
      sentSql.some((sql) =>
        sql.includes('alter table schema_migrations enable row level security'),
      ),
    ).toBe(true);
    expect(sentSql.some((sql) => sql.includes('revoke all on schema_migrations from anon'))).toBe(
      true,
    );
    expect(
      sentSql.some((sql) => sql.includes('revoke all on schema_migrations from authenticated')),
    ).toBe(true);
  });

  it('only revokes from roles that exist, so a plain Postgres without Supabase roles still works', async () => {
    const client = makeFakeClient();
    const querySpy = vi.spyOn(client, 'query');
    await ensureMigrationsTable(client);

    const revoke = querySpy.mock.calls
      .map(([sql]) => sql.toLowerCase())
      .find((sql) => sql.includes('revoke'));
    expect(revoke).toMatch(/pg_roles/);
  });

  it('is idempotent: running it twice against the same database does not throw', async () => {
    const client = makeFakeClient();
    await ensureMigrationsTable(client);
    await expect(ensureMigrationsTable(client)).resolves.toBeUndefined();
  });
});

describe('backfillMigrations', () => {
  it('records a migration as applied without ever sending its SQL', async () => {
    const client = makeFakeClient();
    const querySpy = vi.spyOn(client, 'query');
    await backfillMigrations(client, ['0001_init.sql']);

    const sentSql = querySpy.mock.calls.map(([sql]) => sql);
    // Only the tracking-table DDL and the insert — never anything read from the migration file.
    expect(sentSql.some((sql) => sql.toLowerCase().includes('create table'))).toBe(true);
    expect(sentSql.some((sql) => sql.toLowerCase().includes('insert into schema_migrations'))).toBe(
      true,
    );
    expect(sentSql.every((sql) => !sql.toLowerCase().includes('create table event'))).toBe(true);
  });

  it('is safe to call twice for the same filename (on conflict do nothing)', async () => {
    const client = makeFakeClient();
    await backfillMigrations(client, ['0001_init.sql']);
    await backfillMigrations(client, ['0001_init.sql']);
    const drift = await getDrift(client);
    expect(drift.applied).toEqual(['0001_init.sql']);
  });
});
