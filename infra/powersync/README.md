# PowerSync — server-side configuration [Dev B]

ADR-002's sync engine (Postgres ↔ SQLite via PowerSync). This directory holds what Dev B owns:
the sync streams PowerSync uses to decide what each device is allowed to replicate. It does
**not** hold the client half — the device's sync schema and the PowerSync client SDK wiring live
in `apps/mobile`, which is Dev A's stream (CLAUDE.md §1); see the tracking issue below.

## What is here

- `sync-streams.yaml` — the stream definitions. **Deployed and validated against the live
  instance 2026-09-10.**

## Status — live as of 2026-09-10

The project is up and replicating. Standing it up took three corrections to what this file
previously claimed, all of them recorded here because each is the kind of thing that looks done
from inside the repo and is not:

1. **`0001_init.sql` had never been applied to the live database.** Nor had `0002` or `0003`.
   All three were tracked as done because their PRs merged. The schema did not exist until
   2026-09-10; PowerSync had nothing to replicate before then. Applied and verified since — six
   tables, four indexes, RLS on all six, 11 policies, the `0003` trigger.
2. **The sync rules were in the wrong format and would never have loaded.** This file was drafted
   as `bucket_definitions:`, which the edition-3 instance does not accept.
3. **Two of the data queries could not have worked in that format regardless.** `event_exception`
   and `participant` scope through `event` → `calendar`, and old-style Sync Rules data queries
   cannot join ("Must SELECT from a single table"). Sync Streams support joins and subqueries,
   which is what the rewrite uses; three-table depth validated on the live instance.

**Replication is confirmed flowing**, not merely connected: three probe rows inserted directly
into `app_user`/`calendar`/`event` showed up as three replicated operations in the instance
metrics, and were then deleted.

## The 1000-result limit (#494)

**PowerSync caps a stream's parameter query at 1000 results, and past it the whole stream fails**
for that user (`PSYNC_S2305 Too many parameter query results`, surfaced as `PSYNC_S2001`), so
every device of the account stops downloading. `event_exception`, `participant` and
`sync_conflict` used to scope through a subquery returning one row per event; the owner's account
crossed 1000 events by subscribing to one holiday feed (2026-10-04). Since `0016` they carry their
own `owner_id`, set by a trigger, and scope like `task`.

**Before the next table that hangs off `event`** (or off `task`): give it an `owner_id` the same
way, in its own migration. A subquery is only safe when what it returns stays small — calendars,
today. Deploying a stream change: **apply the migration first**, then paste and validate the yaml
(step 5 below), because the new queries read the new column.

## Credentials

The client's PowerSync connection secret was handed to Dev A on 2026-09-10 and belongs in
`apps/mobile`'s environment config — **never in this repo**. Wiring it up is part of
[#69](https://github.com/tux1235/kairos/issues/69). The device's schema landed 2026-09-10; what
is still missing is the session token the connector authenticates with
([#73](https://github.com/tux1235/kairos/issues/73)).

## Client authentication (dashboard step, added after #94)

**This step was missing from the runbook below, which is why the instance rejected every device
session until it was found and fixed by hand on 2026-09-12.** Standing up a second environment
(staging) would hit the same two errors in the same order if this section is skipped.

PowerSync → the project's dashboard → **Client Auth** needs two settings, not the one a first read
of PowerSync's Supabase guide suggests:

1. **JWKS URI**: `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`. Without it, every connection
   attempt fails with `PSYNC_S2101` (no key matches the token's `kid`).
2. **Audience**: `authenticated`. Custom-JWKS mode (what setting a JWKS URI puts the project into)
   requires the accepted audiences to be listed explicitly — the older Supabase-secret mode this
   project started in had `authenticated` built in, so this only becomes a visible gate once the
   JWKS URI above is set. Its error is `PSYNC_S2105`, and it only appears after `PSYNC_S2101` is
   already cleared.

With both set: a device's session token is accepted, a checkpoint applies, and replication is
confirmed working end to end (#98, 2026-09-13) — see `PROJECT.md`'s Contract/Next-issues history
for the device trace. **Do this in the same dashboard pass as step 3 below**, before step 5's
sync-streams validation, since a project with client auth misconfigured will validate the sync
rules themselves fine and only fail once a real device tries to connect.

## Known duplication, accepted for now

PowerSync's replication connection bypasses PostgREST and therefore Row Level Security — the
ownership checks in `packages/db/migrations/0002_rls_policies.sql` do not apply to it.
`sync-streams.yaml` re-states the same "a calendar belongs to its owner" boundary in each query.
The two are hand-kept in sync, not derived from one source; a changed RLS policy needs the
matching query updated in the same PR, the way a contract change needs `docs/SSD.md` amended in
the same PR (CLAUDE.md §0).

## Tracking

The client half — the device's sync schema, the PowerSync client SDK, and swapping
`apps/mobile/src/event-storage.ts`'s AsyncStorage blob for local event CRUD through the synced
store — is out of this stream's directories and tracked as a GitHub issue for Dev A instead of
built here (CLAUDE.md §1: "If a change needs another stream's directories, stop and open an issue
— do not cross the seam"). Tracked as [#69](https://github.com/tux1235/kairos/issues/69) —
**unblocked 2026-09-10**: the live project it was waiting for now exists.

## Runbook — standing up the project (executed 2026-09-10)

Kept for reference and for standing up a second environment (staging), which has never been done.
Steps 1–3 are unchanged from the original draft and were accurate.

1. **Enable logical replication on the Supabase project.** Dashboard → Database → Replication.
   PowerSync needs `wal_level = logical`, which on Supabase is a project setting, not a
   `postgresql.conf` edit — check whether the project already has it on before assuming it needs
   changing. Changing it restarts the database.
2. **Create a dedicated Postgres role for PowerSync's connection**, per PowerSync's own current
   Supabase integration guide (`https://docs.powersync.com` → "Supabase" under Installation/Source
   databases) — it walks through the exact `create role` / `grant` statements and a publication.
   Deliberately not hand-copied here: PowerSync's required grants have changed across versions
   before, and a stale copy in this file would be worse than pointing at the source. Restrict the
   publication to the six `0001_init.sql` tables — no group/resource/schedule_job tables exist yet
   to accidentally include.
3. **Create the PowerSync project** (`https://powersync.com` — the account signup / ToS / billing
   step nobody but a human can do). Point its source-database connection at Supabase using the
   role from step 2, not the `postgres` superuser and not the `anon`/`service_role` API keys —
   PowerSync connects directly to Postgres over the replication protocol, bypassing PostgREST
   (and therefore RLS), which is why `sync-streams.yaml` restates `0002`'s boundary by hand.
4. **Apply the migrations first if the database is empty.** Not in the original draft, and the
   reason this took two attempts: there was no migration runner in this repo and nothing recorded
   which migrations were live. **Fixed by #75** — `packages/db`'s `migrate:status`/`migrate:apply`
   (see `packages/db/README.md`) replace the hand-paste: `migrate:status` reports drift read-only,
   `migrate:apply` applies whatever is pending, one transaction per migration. Still verify after
   (tables, indexes, `pg_policies`, `pg_trigger`) rather than trusting the absence of an error.
5. **Paste `sync-streams.yaml` into the dashboard's sync-streams editor**, replacing the starter
   contents entirely, and **Validate before deploying**. Validation is the cheapest signal that
   step 2's grants are complete — if PowerSync cannot see the tables, it says so here.
6. **Verify replication is actually flowing** before handing the connection secret to Dev A:
   insert a row directly (SQL Editor) and confirm the instance metrics show replicated
   operations. This is the step most likely to silently fail if step 2's grants are incomplete —
   PowerSync's connection reports healthy while replicating nothing.
7. **Hand the client connection secret to Dev A** (`apps/mobile`'s environment config, not this
   repo's `infra/`) once step 6 is confirmed, so
   [#69](https://github.com/tux1235/kairos/issues/69) has something live to connect to.

**Cost note:** check PowerSync's plan against `infra/README.md`'s €150/month ceiling (NFR-10)
before committing to a tier — re-check at the next phase boundary, per that file.
