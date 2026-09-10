# ADR-002 — PowerSync over Postgres for offline-first sync

- **Status:** Accepted
- **Date:** 2026-08-18
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §6.2, §6.6, NFR-2, NFR-9, NFR-10

> **Sign-off required**, as with ADR-001. Not ratified until all three have approved.

## Context

NFR-2 makes offline-first a foundational decision, not a later feature: every read and write
must work with the network disabled, and writes must queue and reconcile on reconnect. Users
review productivity apps down specifically for being useless offline.

That leaves three broad options:

1. **Hand-build a sync protocol** over the API — change feeds, tombstones, clocks, conflict
   resolution, backfill, partial sync.
2. **Adopt a CRDT library** and treat the calendar as a convergent replicated data type.
3. **Adopt a purpose-built Postgres↔SQLite sync engine.**

## Decision

**PowerSync over Supabase Postgres, with SQLite on device.**

> **Amended 2026-09-10** — this line originally read "with SQLite on device via WatermelonDB".
> See the amendment at the foot of this file. The sync decision itself is unchanged.

- The local SQLite database is the source of truth for the UI. All reads and writes hit it
  first; the sync engine reconciles in the background.
- Bucket-based partial sync keeps a device from downloading calendars it does not display.
- Conflict resolution is server-side, last-write-wins **at field level**, with a visible banner
  when a user's pending change was superseded.

## Why not the alternatives

**Hand-building sync** is where small teams lose months. It looks like a two-week job and is
not; the failure modes (lost writes, duplicated events, clock skew) are exactly the ones that
destroy trust in a calendar and are hardest to reproduce.

**We deliberately avoid CRDTs.** They are the right tool for collaborative text editing and
unnecessary complexity for queued writes. SSD §3.3 puts real-time collaborative editing of a
single event out of scope for v1.0, which removes the only requirement that would justify them.
Last-write-wins with a visible conflict banner is sufficient and explicable to a user.

## Trade-offs accepted

- A managed dependency sits on the critical path of the core value proposition. If PowerSync
  changes its pricing or is discontinued, sync is a rewrite, not a swap.
- Field-level last-write-wins will lose a concurrent edit occasionally. The mitigation is that
  it must always be **visible** (NFR-9: sync failures are surfaced and retryable, never silent)
  — a silent loss is a bug, a shown-and-explained loss is a design decision.
- Bucket configuration becomes a piece of production configuration nobody owns by default.
  It is Dev B's, explicitly.

## Boundary with external providers

External calendars are **mirrored, not owned** (SSD §6.6). Provider `etag` / `sync_token` values
are stored and respected. On conflict for an event the provider owns, **the provider wins and
the user is told.** This is a different rule from Kairos-native events and the two must not be
conflated in the implementation.

## Revisit condition

If P3's two-week soak test shows duplicate or lost events that trace to the sync layer rather
than to provider identity rules, reopen this ADR before starting P4.

## Consequences

- `packages/db/migrations` must stay compatible with PowerSync's replication requirements;
  migrations are Dev B's alone, partly for this reason.
- The cost ceiling (NFR-10, ~€150/month at 10k MAU) includes PowerSync; it must be re-checked
  at each phase boundary rather than assumed.

---

## Amendment, 2026-09-10 — WatermelonDB is dropped

**Status:** proposed. Needs the same three signatures as the decision above, which this does not
otherwise change.

**What was wrong.** The decision named "SQLite on device via WatermelonDB" alongside PowerSync.
Those do not compose. PowerSync's React Native SDK ships its *own* SQLite database
(`@op-engineering/op-sqlite`) and its own reactive query layer (`watch()`, and `useQuery` from
`@powersync/react`). There is no WatermelonDB adapter for it. Running both means two SQLite
databases with a hand-written bridge copying rows between them — which is the hand-built sync
this ADR adopted PowerSync specifically to avoid, reintroduced one layer down and with the same
failure modes (lost writes, duplicates) the "Why not the alternatives" section names.

**What the decision should have said.** PowerSync's own SQLite *is* the local database. It
already provides the property WatermelonDB was chosen for — SSD §6.2's "observable local store;
components re-render on record change without polling" — so nothing is given up. SSD §6.2 already
offered "op-sqlite + Drizzle" as an alternative in the same cell, so this is closer to picking
one of two options that were always on the table than to reversing a decision.

**What changes in practice.** The local schema is declared with PowerSync's `Schema`/`Table`
(`apps/mobile/src/sync/schema.ts`) and mirrors `packages/db/migrations/0001_init.sql` column for
column, because PowerSync replicates Postgres rows verbatim. Reads are watched queries. Nothing
about buckets, conflict resolution, the cost ceiling or the provider boundary moves.

**One thing the amendment exposes rather than causes.** `alerts[]` and `alarm` (FR-6) have no
column in `0001_init.sql`, so they cannot sync at all — under either local database. They live in
a PowerSync local-only table, which keeps them on the device that set them and does not pretend
otherwise. Making reminders cross devices needs columns on `event`, which is a migration, which
is `packages/db` and needs all three signatures. Not smuggled in here.
