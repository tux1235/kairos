# ADR-027 — Optional attendance: the solver decides who comes, and never trades a person for a preference

- **Status:** Accepted — contract signed by Dev A (2026-10-04), Dev B and Dev C (2026-10-06), relayed by the owner
- **Date:** 2026-10-06
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.2 (D-1), §6.5, §10 (P5), issues #463, #489, #413, #446

## Context

`Objective` has carried `max_attendance` since the contract's first version, and the CP-SAT model
has done nothing with it: every participant a session names is required, so every schedule that
exists at all already has full attendance. P5 is where that changes (SSD §10, Dev C's line).
Contract `1.3.0` is the additive surface all three signed on #463: `Session.optional_participants`
and `Assignment.absent`.

What the contract alone does not say is what "optional" costs, which hard rules stop applying
when somebody is left out, or what `max_attendance` then means next to `compact` and `balanced`.

## Decision

Contract `1.3.0`, additive, and the model behind it:

1. **`Session.optional_participants` are people invited who need not come.** The solver makes one
   decision per (session, invitee) and lists whoever it leaves out on that session's
   `Assignment.absent`, sorted. Nobody from `participants` ever appears there — they are required,
   and a request listing one id in both keys is refused by `/validate` with `schema_invalid`
   (a schema cannot compare two keys).
2. **An absence relaxes that person's _time_, nothing else.** `no_double_booking`,
   `min_gap_between_sessions`, `max_per_day` and `max_per_week` all read who is actually there:
   an invitee joins those groups through an interval, or a counted literal, that exists only while
   they attend. Every rule of the session's own — its window, `fixed_at`, opening hours, its room —
   holds unchanged.
3. **Attendance is never traded for a preference.** Phase one _assumes_ full attendance (a CP-SAT
   assumption, the one constraint that can be retracted), so a schedule with everybody is what
   comes back whenever one exists. Only if that is refused is leaving somebody out considered, and
   then the absence count enters the objective weighted so that one absence costs more than every
   declared soft rule broken in full (`ABSENCE_PRECEDENCE`). Somebody is left out only when a
   _hard_ rule leaves no alternative.
4. **`max_attendance` therefore adds no rule of its own.** Attendance already outranks every soft
   rule under all three objectives; `max_attendance` is the objective of a job that wants nothing
   else shaped, where `compact` also minimises the span and `balanced` also levels each person's
   busiest day. With nobody optional it is still a no-op, as it has always been.
5. **An invitee who cannot come is not a reason to refuse the job.** `/validate`'s
   `participant_fully_busy` and `participant_over_limit` read a participant's required sessions
   only. Being fully busy on sessions one is merely invited to is a reason to drop that person,
   which is the solver's decision, not validation's.

## Why

Phase one of the solve is satisfaction-only and deliberately carries no objective (#320's two-phase
split, documented in `solve.py`). An assumption is what lets full attendance be _tried first_
without an objective and without a second model: constraints otherwise only ever accumulate, and
phase two needs the same model with the assumption gone.

Weighting, on its own, would have been enough in the normal case but not in the honest one — when
the optimising pass runs out of time the result falls back to phase one's schedule, and without
the assumption that schedule could leave people out for no reason at all.

## Trade-offs accepted

- **A room must seat everyone invited.** The headcount a resource sees counts required and optional
  people alike, so leaving somebody out frees their time, never a seat, and a session whose largest
  room of its class cannot hold everyone invited is refused before solving. Variable room demand is
  a larger change to `resource_capacity` than #463 asked for.
- **Soft rules read a participant's required sessions only.** `compactness`, `fair_load`,
  `max_sessions_per_day` and `preferred_time_of_day` do not see a session that person may not
  attend. Weighing a preference about time somebody might not be there for is guesswork whichever
  way it is resolved.
- **An absence is not a `Violation`.** `Violation.constraint_type` is the contract's closed
  soft-constraint enum, and nobody _declared_ attendance. The explanation reports absences only
  through `most_valuable_relaxation`; `Assignment.absent` is where a client reads who, which is
  what it is for.
- **Phase one's cap is split in two** when anything is optional, so two satisfaction passes still
  fit inside `MAX_SOLVE_SECONDS` and NFR-4's 10 s first-feasible guarantee. A job with optional
  people gets half the budget per pass.

## Revisit condition

Revisit the headcount trade-off when a coordinator in P7's closed beta has a session that only
fits once somebody is left out. Revisit the soft-rule limit if a schedule's shape is visibly wrong
for somebody who is optional in most of their sessions.

## Consequences

- `solver.schema.json` is at `1.3.0`; `Session.optional_participants`, `Assignment.absent` and a
  described `Objective`. `packages/contracts/src/types.ts` mirrors all three.
- `openapi.yaml` needs no change: `/v1/schedule-jobs` and `/v1/schedule-jobs/validate` reference
  `SolveRequest` and `Solution` by `$ref`.
- Dev A's client side is **#489** — choosing who is optional, and showing who could not come.
  Until it ships, no Kairos request sends `optional_participants`, so nothing in the app changes.
- Dev B's job worker stores and returns `Solution` whole, so `absent` reaches the client already.
