# ADR-023 — A published schedule: one feed per job, named at publish time

- **Status:** Proposed — Dev B, 2026-10-04. Needs Dev A's and Dev C's signatures on #456
  (`0017` and `openapi.yaml` are frozen surfaces, CLAUDE.md §2).
- **Date:** 2026-10-04
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.2 (D-3), §6.4, §6.6, §9.3, §10 (P5), ADR-018, issues #456, #365

## Context

D-3 says publishing a generated schedule creates a subscribable ICS feed, and §6.6 says a
published schedule is immutable and versioned. §6.4 gives `published_schedule` five columns:
`id, solution_id, ics_feed_token, version, published_at`. Building it showed three gaps:

1. **Versions need a line to count along.** With `solution_id` alone, each rank would be its own
   feed, and publishing rank 2 after rank 1 could not be "version 2 of the same feed".
2. **The server has no names.** The solver contract carries only keys (`s1`, `r1`). Session and
   room names live in the coordinator's draft, on their device (`nameBookOf`, #364). A feed of
   `s1` in `r1` is not a schedule anyone can read.
3. **#456 asks for a revocable token**, and the SSD has nowhere to record a withdrawal.

#456 also left open whether a feed is the whole schedule or one per participant.

## Decision

`0017_published_schedule.sql` adds `published_schedule` with the SSD's columns plus:

1. **`job_id`.** Versions count per job. A publish from the same job is version n+1 behind the same
   token, whatever rank it publishes, so a subscriber's events move instead of doubling. Each
   session's `UID` is its key plus the job's id, the same in every version.
2. **`names` (jsonb).** `{ name, sessions: {key: name}, rooms: {key: name} }`, sent with the
   publish and stored on that version. A rename is a new version like any other change. People's
   names are never sent, because the feed is public.
3. **`revoked_at`.** Withdrawing a feed marks every version behind its token. The feed stops
   answering. The next publish starts a new token and continues the version count.
4. **A feed is the whole schedule**, every session (the owner's call, 2026-10-04). A per-person
   feed would be additive later: a filter on the same rows, with its own tokens.
5. **Writes go through two `security definer` functions, never the table.** `publish_schedule`
   locks the job, picks the next version and mints the token (244 random bits) in Postgres.
   `revoke_schedule_feed` withdraws. The feed is read signed out through `published_feed`,
   granted to anon, which needs the token. No policy lets anon see the table.

## Why

Each addition is the smallest thing that meets #456's acceptance criteria. Storing names at
publish time keeps "a version never changes" true: a later edit to the draft cannot rewrite what
subscribers already have. Doing the writes in functions keeps the version number and the token
out of the caller's hands.

## Trade-offs accepted

- **Per-person feeds are not built.** A student subscribing to a school's exam feed sees every
  class's exams. This is acceptable for P5's exit (one Google Calendar user subscribes), and it can
  be revisited when #459's emails can hand each person their own URL.
- **Earlier versions are readable only behind a live token.** After a withdrawal, the old versions
  stay listed for their owner but are no longer served.
- **Times are UTC (`Z`), with no `TZID`.** A session is one placed instant, never a series, so
  nothing depends on the zone's rules. Calendar apps show it in the viewer's own zone.

## Revisit condition

Revisit when a coordinator in P7's closed beta asks for each person's own feed, or when a calendar
app is seen showing a republished session twice instead of moving it.

## Consequences

- SSD §6.4's `published_schedule` row is amended to list the three columns.
- `openapi.yaml` gains `POST /v1/schedule-jobs/{id}/publish`, `GET .../published`,
  `DELETE .../feed` and the public `GET /v1/feeds/{token}.ics`. #365 (Dev A's publishing flow)
  builds on these and sends the names its draft already holds.
