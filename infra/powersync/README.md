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
— do not cross the seam").
