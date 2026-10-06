# ADR-026 — Sharing free/busy with a job: consent by link, times through one function

- **Status:** Accepted — signed by Dev A, Dev B and Dev C on 2026-10-06 (relayed by the owner)
- **Date:** 2026-10-06
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.2 (D-1, D-2), §6.4, §12.2, ADR-008, ADR-025, issues #458, #462, #470

## Context

D-2 says participants who have Kairos or a connected calendar "can share automatically instead
of manually, and can share free/busy only, never event contents". #458 asks for consent per job,
revocable, and for RLS to keep the job's owner out of the sharer's events. The SSD has no table
for the consent. It also doesn't say how a Kairos user reaches a job that isn't theirs.

## Decision

`0019_free_busy_share.sql` adds `free_busy_share` (`job_id`, `user_id`, `created_at`, one row
per user and job). In more detail:

1. **Consent is given through the job's availability link** (ADR-025), signed in:
   `PUT /v1/availability/{token}/free-busy`. The link is what the coordinator sends. Holding it is
   already what lets someone answer for the job, so no other way to find a job is needed.
   `DELETE` revokes, on an expired link too.
2. **Event and calendar RLS do not change.** The owner reads through `shared_busy_events`, a
   `security definer` function. It checks that the caller owns the job and returns each sharer's
   event _times_ only: start, end, zone, all-day, busy status, rule, and each exception's
   recurrence id, cancellation and override times. No title, place, notes, URL or calendar name.
3. **The API turns the times into intervals** (`shared-free-busy.ts`, using core's
   `expandRecurrence` and `computeBusyIntervals`). `GET /v1/schedule-jobs/{id}/free-busy` returns
   only the intervals, clipped to the horizon. They are ready for `Participant.busy` and for
   core's `aggregateAvailability` as a person's `freeBusy` (#462).
4. **Every calendar counts except subscribed ICS feeds** (`source = 'ics'`). Those are overlays,
   someone else's schedule laid over one's own, and #470 asked to keep them out.
5. **The sharer's `display_name` and `email` go to the owner** with the intervals, so the
   coordinator can match the sharer to a roster member or participant.

## Why

A function returning only time columns makes "nothing but intervals leaves the user's rows" a
property of the database, not of one API route. Expanding in the API keeps recurrence maths in
core, where the golden files test it. SQL can't expand an RRULE (ADR-022 found the same).

## Trade-offs accepted

- **The owner learns the sharer's email.** It is an identity, not event contents, and the user
  consented to this owner. A roster without emails can't otherwise be matched.
- **An override moved more than a week outside the horizon is missed.** The expansion looks a
  week either side. That is rare, and the cost is one missed busy block.
- **A rule core refuses counts as its first instance only**, as the client draws it.

## Revisit condition

Revisit when a coordinator in P7's closed beta needs to match sharers without emails, or when a
missed busy block is traced to a far-moved occurrence.

## Consequences

- SSD §6.4 lists `free_busy_share`.
- `openapi.yaml` gains `PUT`/`GET`/`DELETE /v1/availability/{token}/free-busy` and
  `GET /v1/schedule-jobs/{id}/free-busy`.
- Dev A's client side (offering "share my calendar instead" to a signed-in user, and reading the
  intervals into a job in #469) is a client issue to file.
