# ADR-022 — A task's fields, and a task that belongs to one occurrence

- **Status:** Accepted — signed by Dev A, Dev B and Dev C on 2026-10-03 (relayed by the owner)
- **Date:** 2026-10-03
- **Deciders:** Dev A, Dev B, Dev C
- **Related:** SSD §5.1 (FR-14), §6.4, §10 (P5), NFR-2, ADR-006, ADR-008, issues #455, #467, #465

## Context

FR-14 asks for "lightweight tasks with optional due dates that appear in the calendar surface".
The SSD's data model had no task entity, and #455 left the fields to the all-three sign-off on
its migration. While shaping #467, the owner added one thing beyond FR-14's text: **a task can
belong to an event** ("Bring lab coat" on Tuesday's lab), shown in the event editor, the Tasks
tab and on the calendar.

## Decision

`0015_task.sql` adds `task`:

1. **The fields are the smallest FR-14 needs:** `title`, an optional due, `completed_at` (null
   while open), `owner_id`. Notes, lists, priority and repeating tasks are not in FR-14 and are
   not here. Auto-scheduling stays deferred (SSD §5.3).
2. **The due follows ADR-008's all-day rule:** `due_utc` plus `due_tz`, both or neither, and
   `due_all_day` for a due that is a date, stored as local midnight in `due_tz`.
3. **A task can belong to one occurrence, never a whole series:** `event_id` plus
   `occurrence_start_utc`, the occurrence's original start (the key `event_exception.recurrence_id`
   uses). For a non-repeating event it is the event's start, and a trigger keeps it equal when
   the event moves. A moved occurrence keeps its original start, so the task follows it.
4. **A linked task has no due of its own.** Its due is its occurrence's start, read from the
   event (with any override), so a moved event never leaves a stale due.
5. **When the occurrence goes, the task stays,** in the database rather than the client: deleting
   the event (in the app, through the sync loop, or by a calendar's cascade on a disconnect) or
   cancelling the occurrence makes the task standalone. Its due becomes the occurrence's start
   (the moved start if an override moved it), with the event's zone and all-day flag.
6. **The owner's alone:** RLS lets a user read and write only their own tasks, and link one only
   to an event in a calendar they own. Tasks replicate through PowerSync's `owned_task` stream,
   written straight to Supabase like events (no REST routes, no `openapi.yaml` change). They
   never sync to a provider.

## Why

The plain table is the least that meets FR-14. Signing the event link with it costs one review
instead of two. Releasing tasks in triggers is the only place that sees a provider's delete,
which arrives through the sync loop with no client present. Nothing a person wrote should
disappear because Google dropped an event.

## Trade-offs accepted

- **Edits that change a series without deleting a row don't release its tasks.** Shortening a
  series ("this and all future", an `UNTIL`) or moving the whole series changes which original
  starts exist, and SQL cannot expand an RRULE. A task linked to an occurrence that no longer
  exists stays linked to an occurrence the client cannot find. The client should show it as
  standalone, due at `occurrence_start_utc`. Overrides have the same problem today.
- A task created offline and linked to an event that was deleted before it uploaded is refused
  by the foreign key when it uploads.
- A task's due can only be a time or a date, never a range or a "someday".

## Revisit condition

Revisit the link if a linked task is found in use pointing at an occurrence the series no longer
has, or if people ask for a checklist that comes back with every occurrence. That would be a
repeating task, which FR-14 doesn't include.

## Consequences

- SSD §6.4 lists `task` (amended in the same PR).
- Dev A declares `task` in the device schema (`apps/mobile/src/sync/schema.ts`) for #467.
- Dev C reads tasks for #465 (tasks in D-4 free time).
- Going live is three steps: apply `0015`, deploy the streams in the PowerSync dashboard, and
  check that the replication publication covers `task`.
