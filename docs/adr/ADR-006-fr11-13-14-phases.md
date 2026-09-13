# ADR-006 — FR-11, FR-13 and FR-14 are placed after P2

- **Status:** Accepted — team agreed 2026-09-13
- **Date:** 2026-09-13
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.1, §10 (P3, P5, P6), ADR-005

## Context

SSD §5.1 calls all of Tier 0 the P2 milestone, but §10 only partly places three of its
requirements, and none of them has an issue:

- **FR-11** widgets and platform surfaces — §10 names widgets and the Live Activity in P6; the
  assistant intents and share-sheet capture are in no phase.
- **FR-13** colour and categorisation — §10 names per-calendar colour in P3; per-event colour and
  tags are in no phase. Calendars already carry a colour the board draws with.
- **FR-14** tasks — in no phase at all.

The team agreed on 2026-09-13 that the P2 dogfood needs none of them.

## Decision

- **FR-13 → P3, whole.** Per-event colour and tags join per-calendar colour on Dev A's P3 line.
- **FR-14 → P5.** Tasks are a new entity across all three streams; they are P5's first unit of
  work. If P5 cannot hold them, they go to the backlog as `phase:P8+` rather than into P6 or P7.
- **FR-11 → P6, whole.** Assistant "add event" intents and share-sheet capture join widgets and
  the Live Activity on Dev A's P6 line.

## Why

1. **FR-13 belongs with provider sync.** FR-13 requires colour to survive sync to external
   providers, and P3 is where those providers arrive — designing colour and tags before their
   mappings are known would be designed twice.
2. **FR-14 touches every frozen surface** — a table (so a migration and three sign-offs), the
   OpenAPI contract, sync streams, and every view. It wants to start a phase, not interrupt one.
   P4 is the solver and should not share the team; P5 is the lightest phase and D-4 true free
   time is the one feature a task with a due date naturally feeds.
3. **FR-11 is native work that waits on iOS.** Widgets, Live Activity, intents and the share
   sheet are all Swift/Kotlin surfaces; doing them together in P6 means one pass of native
   tooling, long after the first iOS build exists.

## Trade-offs accepted

The dogfood and P3/P4 run without event colours, tags, tasks or any home-screen presence. Tasks
may not make v1.0 at all if P5 is full — accepted as a smaller loss than delaying the solver or
sharing.

## Revisit condition

- The dogfood reports calendar colour alone cannot tell events apart → per-event colour moves
  forward, still within P3's start.
- P5 is scoped and has no room → FR-14 goes to `phase:P8+`, and this ADR records it.

## Consequences

SSD §5.1 and §10 carry the placements; PROJECT.md stops listing the three as an open question.
Issues are opened when each phase starts, not now.
