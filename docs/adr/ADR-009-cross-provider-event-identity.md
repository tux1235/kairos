# ADR-009 — Cross-provider event identity and deduplication

- **Status:** Accepted 2026-09-17
- **Date:** 2026-09-17
- **Deciders:** Dev C (`ercegbojega`, proposed on #174); Dev A (`matija-tusek`, accepted on #174)
- **Related:** SSD §7 (Dev C P3: "cross-provider deduplication and the event-identity rules that
  stop the same meeting appearing three times"); FR-8, FR-10; ADR-008; #155, #157

## Context

P3 mirrors Google, Microsoft and CalDAV calendars (#157, #158) and already speaks iTip
invitations (FR-8) and ICS import/export (FR-10, ADR-005). All three routes can hand Kairos a
copy of the same real-world meeting: a native event from a provider's own API, the same meeting
forwarded as an iTip invite, and/or the same meeting re-imported from an `.ics` file. Nothing in
the schema says two rows are the same meeting, so nothing stops it appearing three times on one
calendar.

`services/integrations/src/ics-export.ts` already writes an ICS `UID` today — `${event.id}@kairos.app`,
Kairos's own row id, not anything an external provider would recognise. `ics-import.ts` already
parses `UID` off an incoming `VEVENT` but only carries it into the `skipped` report; it is
discarded on a successful import. Both point at the missing piece: nothing about an `event` row
says which provider-native identity it corresponds to.

## Decision

1. **The iCalendar `UID` (RFC 5545 §3.8.4.7) is the cross-provider identity key.** Two candidate
   event rows with the same non-null `uid` are the same real-world meeting. A `null` `uid` has no
   identity and is never deduplicated against anything, including another `null`.
2. **`event` gains a `uid` column** (`text`, nullable — Dev B's migration, #157/#152 lineage).
   A provider sync writes the provider's own UID; ICS import writes the `VEVENT`'s `UID`
   (`ics-import.ts` already parses it — it stops being discarded); a locally-created event is
   free to carry `null` until something exports or invites it, at which point the exporting code
   generates one and persists it, rather than deriving a throwaway one at export time the way
   `ics-export.ts` does today.
3. **`packages/core` owns the identity rule as pure grouping logic, not conflict resolution.**
   `groupByUid` partitions a list of candidate events into groups that share a `uid` (each
   `null`-`uid` event is its own singleton group). It does not pick a winner within a group —
   that needs the account/calendar ownership context (which connection owns which calendar,
   SSD §6.6's "mirrored, not owned" rule) that a pure `packages/core` function does not have and
   should not be given. Picking a winner, and telling the user about a genuine field conflict, is
   `#157`'s job at the sync layer, informed by this grouping.

## Why

1. **Zero new infrastructure.** FR-8 and FR-10 already require Kairos to read and write
   iCalendar `UID`s this phase. Reusing it as the identity key means P3's sync work (#157, #158)
   consumes one already-planned field instead of inventing a second identity scheme alongside it.
2. **It is the same key providers themselves use.** Google, Microsoft and CalDAV all preserve the
   organizer's `UID` when an invite is forwarded via iTip, which is exactly the case ("the same
   meeting arrives twice") this ADR exists to catch.
3. **Keeping `packages/core` to grouping, not merging, matches `availability.ts`'s existing
   restraint** (ADR-008's neighbour, this same module family): a pure function should not guess
   at a policy — here, which provider wins — that depends on account/connection state it was
   deliberately not given.

## Trade-offs accepted

- A `null` `uid` means two genuinely-identical locally-created events (no provider, no export,
  no invite yet) cannot be recognised as duplicates. Accepted: nothing in this phase creates that
  case, and guessing an identity for a purely local event bakes in a product decision nobody made
  (the same reasoning `availability.ts` already applies to all-day conflict detection).
- A provider that reuses or changes a `UID` across genuinely different events (known to happen in
  the wild, rarely) will falsely merge or split. Not defended against here — revisit if #157's
  dogfood finds it.

## Revisit condition

- #157's live Google sync finds a case where `UID` alone is not enough (a provider that recycles
  UIDs, or omits them) → widen the key, most likely to `(uid, provider)` or add a fallback.
- P5 sharing or P8+ groups scenarios put the same event under two different owning calendars for
  two different users → the "one winner" assumption in #157 needs its own ADR.

## Consequences

- **Dev C:** `packages/core` gains `groupByUid` (or equivalent), test-first, pure, no I/O.
- **Dev B:** `0005`-lineage migration adds `event.uid text`; `ics-import.ts` stops discarding the
  parsed `UID`; `ics-export.ts` writes the stored `uid` instead of deriving one from `event.id`;
  #157/#158's sync writes the provider's UID and calls `groupByUid` before deciding whether a
  provider row is new or an update to an existing one.
- **Dev A:** no client change — `uid` is not user-facing.
- SSD §6.4 should list the new column at the next amendment. Each change above needs all three
  signatures on its PR as usual (`event.uid` touches `packages/db/migrations`, a frozen surface).
