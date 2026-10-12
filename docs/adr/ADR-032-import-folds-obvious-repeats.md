# ADR-032 — Import folds obvious weekly and monthly repeats into one series

- **Status:** Accepted — the owner's request and decision on #656 (2026-10-12), built across the
  seam in Dev B's `services/integrations` and `services/api` on the owner's say-so
- **Date:** 2026-10-12
- **Deciders:** the owner (scope, and building it outside Dev B's session)
- **Related:** SSD FR-10, FR-5, ADR-009, ADR-014, issues #656, #223

## Context

Many exported timetables, a faculty's personal student schedule among them, write every lesson
as its own `VEVENT` with no `RRULE`. Imported as written, a weekly lecture becomes fifteen
unrelated events. Editing one moves only that one, and nothing offers This event / All events.
FR-10 says "ICS import" and nothing about this, so the change needs a decision and an amendment.

## Decision

1. **On a file import only** (`POST /v1/calendars/:id/import`), after `icsToEvents`,
   `foldRepeats` makes each obvious run one series. The first event becomes the master with
   `FREQ=WEEKLY;COUNT=n` or `FREQ=MONTHLY;COUNT=n`, and the rest are dropped.
2. **Obvious means all of these:**
   - none of them has an `RRULE`, and no `EXDATE` or `RECURRENCE-ID` in the file is about them;
   - every field but the date is the same: title, location, notes, URL, busy status, all-day,
     alerts and alarm, colour and tags, and the local start and end in the event's zone;
   - there are **at least 3**;
   - each is **exactly 7 days** after the last on the wall clock (weekly, one weekday at a
     time), or failing that, on the **same day of the next month** (monthly).

   A missed week ends a run, and what follows can be a run of its own. Anything else is imported
   as it came, one event at a time.

3. **The wall clock, not the instant.** A run is judged in the event's zone, so one across a
   clock change holds. An event written as a UTC instant (`…Z`) is judged in the importer's zone
   (`home_tz`, the `defaultTz` a floating time already uses) and its series is written there,
   because a lecture at 08:15 keeps to the local clock and `UTC` has no clock change to follow.
4. **The master keeps the first event's `UID`**, so importing the same file again updates that
   series in place (ADR-009 decision 2), not a second copy.

## Why

The owner asked for it ("only in very obvious cases of repetition"). Turning a file into a series
is the one change that makes a timetable editable as a timetable. Requiring every field to match,
and three exact steps in a row, means a fold never loses anything the file said: the series
expands to exactly the instants it replaced, and that's tested.

## Trade-offs accepted

- **Conservative on purpose.** A course that skips a holiday week becomes two series, not one
  with an `EXDATE`. A lesson moved to another room for one week ends the run there and leaves it
  in pairs, which aren't folded.
- **The other events' `UID`s are gone.** A file imported before this change and then imported
  again keeps its old one-by-one copies beside the new series (all but the first, whose `UID`
  the master keeps). Deleting them is the person's job, not this import's.
- **Not CalDAV, not feeds.** Both key every event by its own `UID` on every pull. Folding there
  would change what they track and what a refresh deletes.
- **No new count in the response.** `imported` simply lists fewer events. Saying "15 became 1"
  would need an `openapi.yaml` field, which is frozen mid-phase.

## Revisit condition

A real export that is plainly one series and doesn't fold, such as one that skips a week, or
with alerts that differ per lesson: allow `EXDATE`s for missed weeks, under a bound such as one
missed week in four. Equally, a fold the owner didn't expect means the rule is too loose.

## Consequences

- SSD FR-10 is amended to say so.
- `services/integrations/src/ics-repeats.ts` holds the rule; `services/api`'s import route calls
  it. Recurrence expansion is still `packages/core`'s; the tests expand each fold with it.
