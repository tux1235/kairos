# ADR-012 — A replicated record for "the provider won"

- **Status:** Accepted 2026-09-21
- **Date:** 2026-09-21
- **Deciders:** Dev B (`marko-majstorovic`, proposed and built on #210); Dev A and Dev C signed
  off in the assistant session that wrote this, relayed by the owner — same pattern `PROJECT.md`
  already records for #188/#194
- **Related:** SSD §6.6 ("mirrored, not owned" — the provider wins on a genuine conflict, and the
  user is told); FR-2, NFR-9; #157, #165, #210

## Context

`pushCalendar` (`services/integrations/src/google-sync.ts`) already handles a `412` correctly: it
pulls the provider's winning copy and overwrites the local row, and counts it in
`PushSummary.providerWon`. Both callers (`services/api`'s manual sync route and the automatic
`sync-loop.ts` sweep) throw that summary away — nothing is persisted, so #165's NFR-9 notice ("a
provider win, a superseded change", `PROJECT.md`'s own words for what's still missing) has
nothing to read. The client can see the event change if it happens to be looking, but not that a
provider overwrote its Kairos copy, which event, or when.

## Decision

1. **A new table, `sync_conflict`, one row per provider-win event.** Columns: `event_id`
   (references `event`, cascades), `account_connection_id` (references `account_connection`,
   cascades), `reason` (`text`, checked to `'provider_won'` only — see Trade-offs), `occurred_at`
   (`timestamptz`, defaulting to `now()`).
2. **Replicated via PowerSync, not a REST endpoint.** `infra/powersync/sync-streams.yaml`'s
   `owned_calendar` stream already carries `event_exception` and `participant` the same way —
   scoped three tables deep (`sync_conflict` → `event` → `calendar.owner_id = auth.user_id()`).
   The client already reads NFR-9 material this way (`apps/mobile`'s "a write that failed and the
   retry that lands it" is local-store material, per `PROJECT.md`'s test table) — a REST list
   endpoint would be a second channel for the same fact with no caller that needs it yet.
3. **`pushCalendar` gains an optional `onProviderWon` callback**, called with the local event's id
   once the `412` branch adopts the provider's copy. `services/api`'s manual sync route and
   `sync-loop.ts` both wire it to a new `ConnectionStore.recordProviderWon(connectionId, eventId)`.
4. **Only the provider-win path is wired.** #210's own context names a second case with "the same
   shape from the user's side" — a superseded pending change (an offline edit that arrives after
   the provider's version already replaced it). Nothing in the current sync engine detects that
   case today (it isn't a distinct code path — `pushCalendar` doesn't know the local write it's
   about to send was itself made obsolete by an even earlier provider change); inventing a
   detection mechanism for it wasn't asked for and isn't built here. `reason` is a `text` column
   with a single-value check rather than a hardcoded literal so a later ADR can widen it without a
   type change, but nothing writes anything but `'provider_won'` yet.

## Why

- **No new infrastructure for the read side.** `event_exception`/`participant` already prove the
  "scope three tables deep" pattern works on the live PowerSync edition (0001's header comment,
  validated 2026-09-10); reusing it means the client's existing sync-stream subscription is the
  whole read path, no new fetch/poll/cache to write or test.
- **A durable table, not a transient response field.** `POST /v1/connections/:id/sync`'s response
  and the automatic loop's log line are both single-shot — a client that wasn't looking at the
  moment either happened would never see them. NFR-9 promises the user is told, not that the user
  was told if they happened to be watching; a row that outlives the request is what makes that
  true for the automatic loop, which runs with nobody watching by definition.
- **A separate table over a field on `event`.** A field would need to be cleared once shown (who
  clears it, and when, is its own small state machine) and can only ever hold the _last_ win —
  two provider wins on the same event between client syncs would silently lose the first. A table
  keeps every occurrence and lets the client decide what "seen" means (SSD §6.6 doesn't specify
  one, and inventing that decision here would be scope this ADR wasn't asked to take).

## Trade-offs accepted

- **No REST surface.** A caller other than a PowerSync-subscribed client (a future integration, a
  support tool) cannot currently list conflicts. Acceptable: nothing today needs one, and adding a
  `GET` later is additive to both the schema and `openapi.yaml`.
- **Nothing marks a conflict "seen" or expires it.** The table only grows. Acceptable at this
  phase's volume (a conflict is the exception, not the steady state — SSD §6.6 treats it as rare
  enough to name specifically); revisit if #165's own read of this table needs a seen/unseen state
  the row itself doesn't carry.
- **The superseded-pending-change case is named, not built.** Restated from Decision 4: this ADR
  covers what `pushCalendar` can already detect (a `412`), not a new detection mechanism for the
  offline case CLAUDE.md §4 would call inventing scope.

## Revisit condition

- The superseded-pending-change case gets its own detection path (most likely inside the client's
  offline-write queue, which is the only place that knows a local write was queued _before_ a
  provider change arrived) → widen `reason`'s check constraint and this ADR, or supersede it.
- #165's read of `sync_conflict` needs to distinguish shown from unshown → add a column (or a
  separate small table) for that state rather than overloading `occurred_at`.
- A non-PowerSync caller needs this data → add `GET /v1/sync-conflicts` to `openapi.yaml`, reusing
  the same RLS scoping this ADR's table already has.

## Consequences

- **Dev B:** `0009_sync_conflict.sql` (migration, all three sign — this ADR is that sign-off,
  relayed); `ConnectionStore.recordProviderWon`/`listSyncConflicts`; `pushCalendar`'s new
  `onProviderWon` callback; both call sites (`services/api/src/app.ts`, `sync-loop.ts`) wired;
  `infra/powersync/sync-streams.yaml` gains one query.
- **Dev A:** no contract change to read against — the client subscribes to the existing
  `owned_calendar` stream and reads `sync_conflict` rows once #165's notice UI is built against
  them (still open work, named in `PROJECT.md`'s next-issues list).
- **Dev C:** no change — this is sync-layer bookkeeping, not a `packages/core` concern.
