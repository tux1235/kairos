# ADR-018 — The publishing flow moves from P4 to P5

- **Status:** Accepted — the owner's decision, 2026-09-29; Dev B and Dev C to be told
- **Date:** 2026-09-29
- **Deciders:** Dev A (owner)
- **Related:** SSD §5.2 (D-3), §6.4 (`published_schedule`), §10 (P4 and P5), issues #364, #365

## Context

SSD §10 gives P4's Dev A a "publishing flow", but everything that publishing produces is P5's.
In §6.4, a solution becomes the schedule by getting a `published_schedule` row, which backs the
subscribable ICS feed (D-3). The row is immutable and versioned: changing it makes version n+1.
"Published ICS feeds with versioning" is Dev B's P5 line, and P5's exit is a coordinator
publishing a schedule that a Google Calendar user subscribes to.

The data model has no other way to mark a solution as chosen: `schedule_job` has only a
`status`. So a P4 publishing flow would have to invent one of three things:

- a "chosen solution" field;
- a write of the solution into a calendar, which the SSD doesn't describe;
- P5's feed and its migration, pulled into P4.

## Decision

**The publishing flow is P5 work.** It comes off Dev A's P4 line in §10 and goes onto P5's,
beside the schedule overlay UI (D-3), and #365 is relabelled P5. P4's client flow ends at the
solution comparison view (#364): the coordinator compares the ranked solutions and judges one
usable. P4's exit criterion is unchanged.

## Why

1. **What publishing produces is P5's:** `published_schedule`, the ICS feed and its versions are
   Dev B's P5 work. A P4 flow would either wait on them or build something they replace.
2. **It doesn't gate P4's exit.** "A valid, conflict-free schedule a human coordinator judges
   usable" is met in the comparison view; nothing has to be published for a coordinator to judge
   it.
3. **The alternatives invent scope** (CLAUDE.md §4), or add a migration and a second stream's work
   to the largest phase.

## Trade-offs accepted

A P4 coordinator can't hand the result to anyone from Kairos. The real school or club that P4 is
run past sees the schedule in the comparison view, not in their own calendar app.

## Revisit condition

If the P4 validation partner can't judge a schedule usable without seeing it in their own
calendar, or Dev B's feed lands early in P4 anyway, publishing comes back to P4.

## Consequences

SSD §10 carries an amendment note pointing here. #365 is relabelled `phase:P5` and loses
`blocked`. It becomes Ready when Dev B's `published_schedule` and feed endpoints are specified.
PROJECT.md drops #365 from P4's client work.
