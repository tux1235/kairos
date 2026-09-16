# ADR-008 — What an event means on the wire: all-day, overrides, reminders

- **Status:** Accepted — owner decided 2026-09-16
- **Date:** 2026-09-16
- **Deciders:** the owner (who holds Dev A, Dev B and Dev C)
- **Related:** SSD §6.4, §10 P3; FR-3, FR-5, FR-6, FR-10; ADR-005; #116

## Context

P3 mirrors Google, Microsoft and CalDAV calendars and exports ICS (ADR-005). Before any of that
sync code is written, three things about the `event` row had no agreed answer, and all three sit
on frozen surfaces (`openapi.yaml`, `packages/db/migrations`):

1. **`all_day`.** The contract says `all_day: boolean` and nothing about what `start_utc`/`end_utc`
   hold when it is true. The editor (`setAllDay`), ICS import and ICS export all already write
   local midnight to the next local midnight in `tz`, and `availability.ts` drops all-day events
   from free/busy — two answers nobody ratified.
2. **`override_payload`.** `event_exception` has the column and no shape, so #116's "This event"
   saves a cancelled occurrence plus an unlinked one-off event. Deleting the series leaves it
   standing, and ICS/providers, which speak `RECURRENCE-ID`, cannot round-trip it.
3. **Reminders.** `alerts`/`alarm` (FR-6) have no column, so they live in a local-only PowerSync
   table: they reach no second device and FR-10's export would drop every `VALARM`.

## Decision

1. **An all-day event runs from local midnight to local midnight in its own `tz`.**
   `start_utc` is 00:00 of its first day in `tz`; `end_utc` is 00:00 of the day after its last
   day in `tz` (exclusive); `tz` is the zone those dates belong to. **Its dates are always read
   in `tz`, never in the viewer's zone**, so a birthday stays on its date for someone travelling.
   A provider's or ICS file's bare date (`{date}`, `VALUE=DATE`) becomes midnight in the
   calendar's zone.
2. **An all-day event follows `busy_status` like any other.** It blocks its whole span in
   free/busy (and so in the P4 solver) when `busy_status` is `busy`. **A new all-day event
   defaults to `free`**, as Google and Apple do; a timed one stays `busy`. Conflict detection
   (and the P3 conflict banners) still ignores all-day events.
3. **`override_payload` is a partial patch of the occurrence.** A JSON object holding only the
   fields that differ from the series, drawn from `title`, `start_utc`, `end_utc`, `tz`,
   `all_day`, `location`, `notes`, `url`, `busy_status`, `alerts` and `alarm`. A field that is absent is inherited, so a
   later series edit still reaches the fields an occurrence did not override. `rrule` and
   `calendar_id` are never in it. **A row is cancelled or carries a payload, never both, never
   neither.** #116's "This event" becomes such a row instead of a detached event.
4. **Reminders are columns on `event`:** `alerts integer[] not null default '{}'` — signed minutes
   before `start_utc`, positive before and negative after, the unit `packages/ui`'s `alerts.ts`
   already uses — and `alarm boolean not null default false`. `event_local` retires.

## Why

1. **Zero data to move.** Every writer in the repo already produces decision 1's shape; the
   alternatives (UTC midnights, separate `date` columns) rewrite all three writers and every
   stored row for the same information. Reading the dates in `tz` is what keeps them floating.
2. **Providers say busy or free on all-day events, and they mean it.** A week of holiday marked
   busy must stop the solver scheduling an exam into it; a birthday must not. `busy_status`
   already says which; defaulting all-day to `free` keeps a new birthday from blocking a day.
3. **A partial patch is what the other side speaks.** A `RECURRENCE-ID` `VEVENT` and a Google
   instance exception both describe one occurrence against its series; a full snapshot would
   stop series edits reaching it, and a linked detached event is a second way to say the same thing.
4. **Two columns are the smallest change that syncs and exports.** An event row belongs to one
   calendar owner today, so per-event reminders are per-person reminders in practice.

## Trade-offs accepted

- An all-day event's instants only mean something together with its `tz`; any reader that uses
  the viewer's zone instead shows it on the wrong day. The contract has to say so loudly.
- Existing all-day rows keep `busy_status = 'busy'` and start blocking free/busy once
  `BusyEvent` widens. Nothing reads free/busy in production yet (P4), so they are not backfilled.
- Reminders are shared by everyone who can see the event row. Invitees keeping their own
  reminders is not possible under this model.

## Revisit condition

- P5 sharing makes one `event` row visible to more than one person who wants their own
  reminders → reminders move to a per-person table (a new ADR superseding decision 4).
- A provider's all-day events arrive in a zone other than the calendar's often enough that the
  dogfood shows them on the wrong day → revisit decision 1 toward `date` columns.

## Consequences

- **Dev C:** `openapi.yaml` documents decision 1 on `Event.all_day`, adds `alerts`/`alarm` to
  `Event`/`EventInput`/`EventPatch`, and defines `EventOverride`; `BusyEvent` gains `busyStatus`
  and `availability.ts` stops excluding all-day events from free/busy.
- **Dev B:** `0005` adds the two reminder columns and the cancelled-xor-payload check; ICS export writes `VALARM` and
  `RECURRENCE-ID` overrides; provider sync maps to these shapes.
- **Dev A:** the client reads all-day dates in `tz`, a new all-day event is `free`, reminders move
  from `event_local` to the event row (migrating what the device holds), and #116's "This event"
  writes an override.
- SSD §6.4 lists the new columns. Each change above needs all three signatures on its PR as usual.
