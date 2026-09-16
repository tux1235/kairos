# @kairos/db [Dev B]

The data layer: `EventStore`/`UserStore` (in-memory dev implementations and the Supabase-backed
ones `services/api` uses live), the P0 development seed, and `packages/db/migrations` — a
**frozen surface** (CLAUDE.md §2), additive-only within a phase, needing sign-off from all three
developers.

## `@kairos/db/seed`

A second entry point exporting only `seed.ts` (`seedUser`/`seedCalendars`/`seedEvents`) — no
`node:fs`, unlike the root export, which pulls in `migration-runner.ts`/`migrations-dir.ts` and
so cannot be bundled by Metro. Use it wherever the seed data is wanted outside a Node process.

**It is development data only.** `services/api` serves it in-process when no Supabase project is
configured, and the `packages/db`/`services/api` suites build against it; nothing writes it to a
real database. The phone app shipped a hand copy of these values as a demo calendar until
2026-09-16, when it was removed from the app (#143) because signing in copied it into accounts.
That copy now lives only in `apps/mobile/test/fixtures/calendar.ts`, for the app's tests.

## Migrations

`packages/db/migrations/000N_*.sql`, applied in filename order. Nothing runs them for you — write
the file, get it signed off, and apply it with the commands below.

### Tracking (#75)

There is no migration runner _inside_ the numbered sequence — `schema_migrations` is created by
the runner itself, on first use, specifically so tracking it needs no sign-off of its own. It
records which migrations have reached a given database and when.

```
DATABASE_URL=postgresql://... pnpm --filter @kairos/db build     # once, or after any src change
DATABASE_URL=postgresql://... pnpm --filter @kairos/db migrate:status            # read-only, safe against production
DATABASE_URL=postgresql://... pnpm --filter @kairos/db migrate:status -- --check # same, but exits 1 if anything is pending (CI)
DATABASE_URL=postgresql://... pnpm --filter @kairos/db migrate:apply             # runs every pending migration, one transaction each
DATABASE_URL=postgresql://... pnpm --filter @kairos/db migrate:backfill 0001_init.sql 0002_rls_policies.sql
```

`DATABASE_URL` is a **direct Postgres connection string** (`postgresql://user:pass@host:5432/db`)
— not `SUPABASE_URL`/`SUPABASE_ANON_KEY`, which go through PostgREST and cannot run DDL. On
Supabase, the connection-string form is under Project Settings → Database.

`backfill` records a migration as applied **without running its SQL** — for a migration that is
already live by other means (this is how `0001`-`0003` need to be recorded: they were pasted into
the Supabase SQL Editor by hand before this runner existed, per the 2026-09-10 postmortem in
`PROJECT.md`). Only ever backfill a migration you have separately verified is actually live —
`getDrift`'s `appliedButMissing` won't catch a backfill that wasn't true.

`apply` wraps each migration's SQL and its `schema_migrations` row in one transaction, so a
migration that fails partway leaves neither behind, and stops rather than skipping ahead to the
next one.

See `test/migration-runner.test.ts` for the runner's own tests (against an in-memory double, not
a live database) and `infra/powersync/README.md`'s runbook for where this fits when standing up a
new environment.
