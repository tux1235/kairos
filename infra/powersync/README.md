# PowerSync — server-side configuration [Dev B]

ADR-002's sync engine (Postgres ↔ SQLite via PowerSync). This directory holds what Dev B owns:
the bucket definitions PowerSync uses to decide what each device is allowed to replicate. It does
**not** hold the client half — the WatermelonDB schema and the PowerSync client SDK wiring live in
`apps/mobile`, which is Dev A's stream (CLAUDE.md §1); see the tracking issue below.

## What is here

- `sync-rules.yaml` — bucket definitions, drafted against `packages/db/migrations/0001_init.sql`.
  Not yet applied to a live PowerSync instance.

## What still needs a human with credentials

Same shape as `0002`/`0003` in the debt register: this is proposed, reviewable configuration, not
a running service.

1. **A PowerSync project**, pointed at the Supabase Postgres instance. Supabase's project needs
   logical replication enabled and a replication-privileged role for PowerSync's connection —
   neither is set from this repo.
2. **`sync-rules.yaml` uploaded** to that project (dashboard or `powersync deploy`, once the
   project exists).
3. **The client's PowerSync connection secret**, which belongs in `apps/mobile`'s environment
   config — Dev A's to wire up once the WatermelonDB schema exists to sync into.

## Known duplication, accepted for now

PowerSync's replication connection bypasses PostgREST and therefore Row Level Security — the
ownership checks in `packages/db/migrations/0002_rls_policies.sql` do not apply to it.
`sync-rules.yaml` re-states the same "a calendar belongs to its owner" boundary in each bucket's
parameter query. The two are hand-kept in sync, not derived from one source; a changed RLS policy
needs the matching bucket updated in the same PR, the way a contract change needs `docs/SSD.md`
amended in the same PR (CLAUDE.md §0).

## Tracking

The client half — WatermelonDB schema, the PowerSync client SDK, and swapping
`apps/mobile/src/event-storage.ts`'s AsyncStorage blob for local event CRUD through the synced
store — is out of this stream's directories and tracked as a GitHub issue for Dev A instead of
built here (CLAUDE.md §1: "If a change needs another stream's directories, stop and open an issue
— do not cross the seam"). Tracked as [#69](https://github.com/tux1235/kairos/issues/69) —
**reopened 2026-09-10**: it had been closed as completed with no matching code in `apps/mobile`,
and genuinely can't start until the project below exists.

## Runbook — standing up the live project (2026-09-10, Dev B, needs a human with credentials)

Prepared so whoever has the Supabase dashboard and can create a PowerSync account can execute this
without re-deriving it. Same shape as the `0002`/`0003` migration hand-off — nothing here can run
from this repo.

1. **Enable logical replication on the Supabase project.** Supabase Dashboard → Database →
   Replication. PowerSync needs `wal_level = logical`, which on Supabase is a project setting, not
   a `postgresql.conf` edit — check whether the project already has it on (newer projects often
   do) before assuming it needs changing. Changing it restarts the database.
2. **Create a dedicated Postgres role for PowerSync's connection**, per PowerSync's own current
   Supabase integration guide (`https://docs.powersync.com` → "Supabase" under Installation/Source
   databases) — it walks through the exact `create role` / `grant` statements and a publication
   (`create publication powersync for table app_user, calendar, event, event_exception,
   participant, account_connection`, or `for all tables` if their guide recommends that instead).
   Deliberately not hand-copied here: PowerSync's required grants have changed across versions
   before, and a stale copy in this file would be worse than pointing at the source. Restrict the
   publication to the six `0001_init.sql` tables — no group/resource/schedule_job tables exist yet
   to accidentally include.
3. **Create the PowerSync project** (dashboard, `https://powersync.com` — this is the account
   signup / ToS / billing step nobody but a human can do). Point its "source database" connection
   at the Supabase Postgres instance using the role from step 2, not the `postgres` superuser and
   not the `anon`/`service_role` Supabase API keys — PowerSync connects directly to Postgres over
   the replication protocol, bypassing PostgREST (and therefore RLS) entirely, which is why
   `sync-rules.yaml` re-states `0002`'s ownership boundary by hand (see "Known duplication" above).
4. **Upload `sync-rules.yaml`** to the new project — dashboard paste, or `powersync deploy` once
   the PowerSync CLI is authenticated against the project. Either way, the file to upload is
   `infra/powersync/sync-rules.yaml`, unmodified from what's on `main`.
5. **Verify replication is actually flowing** before handing the connection secret to Dev A:
   create a test row in `calendar` directly (SQL Editor) and confirm the PowerSync dashboard's
   sync diagnostics show it reaching a bucket. This is the step most likely to silently fail if
   step 2's grants are incomplete — PowerSync's connection will report healthy while replicating
   nothing.
6. **Hand the client connection secret to Dev A** (`apps/mobile`'s environment config, not this
   repo's `infra/` — see the "What still needs a human with credentials" list above, item 3) once
   step 5 is confirmed, so [#69](https://github.com/tux1235/kairos/issues/69) has something live to
   connect the WatermelonDB adapter to.

**Cost note:** check PowerSync's plan against `infra/README.md`'s €150/month ceiling (NFR-10)
before committing to a tier — re-check at the next phase boundary, per that file.
