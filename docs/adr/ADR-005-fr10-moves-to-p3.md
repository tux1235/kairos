# ADR-005 — FR-10 import/export moves from P2 to P3

- **Status:** Proposed — Dev A (owner) 2026-09-13; needs Dev B, whose P2 line it changes
- **Date:** 2026-09-13
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.1, §10 (P2 and P3), issue #72

## Context

SSD §10 puts ICS import/export (FR-10) on Dev B's P2 line, and §5.1 calls every Tier 0
requirement the P2 milestone. The server half is merged (#61, #70). The client half (#72) is
not built, and it is blocked on work that is not the dogfood's:

- export drops every reminder — `alerts[]`/`alarm` have no `VALARM` in `services/integrations`
  (Dev B);
- `all_day`'s wire meaning is unratified, and export has to pick one;
- a moved occurrence (#116) is a cancelled `event_exception` plus a detached event, which export
  cannot yet link back to its series.

P2's exit is a week of dogfooding plus NFR-1/NFR-2 on a mid-range Android. Nobody needs to import
or export a file to use Kairos as their only calendar for that week.

## Decision

**FR-10 is P3 work.** It is taken off Dev B's P2 line in §10 and added to P3's, and #72 is
retitled `[P3]`. P2's exit criterion is unchanged.

## Why

1. **P3 is external calendars.** FR-10 already includes subscribing to remote ICS feeds; import,
   export and feeds share codecs and event-identity rules with the Google/Microsoft/CalDAV work.
2. **Its blockers are P3-shaped** — reminder mapping and `all_day` semantics are the same
   questions two-way provider sync has to answer.
3. **It does not gate the exit.** Holding the dogfood for it would test nothing the exit measures.

## Trade-offs accepted

The P2 milestone (§5.1) no longer means all of Tier 0: a dogfooder cannot bring an existing
calendar in, and has to re-type what they need for the week.

## Revisit condition

If the team decides before the dogfood that re-typing their calendars is unworkable, FR-10's
import half returns to P2 — export can still wait.

## Consequences

SSD §5.1 and §10 carry an amendment note pointing here; PROJECT.md drops #72 from what stands
between P2 and the dogfood.
