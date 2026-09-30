# ADR-019 — FR-2 includes renaming a calendar the user made

- **Status:** Accepted — the owner's decision, 2026-09-30
- **Date:** 2026-09-30
- **Deciders:** Dev A (owner)
- **Related:** SSD §4 (FR-2), ADR-013, issues #236, #239, #385

## Context

ADR-013 read FR-2 as including making a calendar in the app, and #239 amended it to include
deleting one. Nothing let a calendar be renamed after it was made, so a typo in `New calendar`
stayed for good unless the calendar was deleted with its events and made again. The owner asked
for renaming as part of the icons pass (#385).

The `calendar_all_own` policy in `0002` already lets the owner write every column of their own
calendars, so renaming needs no migration and no API change. A subscribed feed is named once, when
it is subscribed (`services/api`), so a new name for a feed holds.

## Decision

**FR-2 includes renaming a calendar the user made** in the app: the same set that can be deleted
(`deletableCalendars`), which includes subscribed feeds. It doesn't include a calendar mirrored
from a provider, whose name is the provider's and would come back on the next sync, or the
account's own calendar.

## Why

1. It completes the lifecycle ADR-013 and #239 began: made, used, deleted, and now correctable.
2. It's client-only: the policy already allows it and no contract changes.
3. Mirrored calendars are left out because renaming them here would be undone by the next pull.
   Renaming at the provider (a write through the integrations) is a different feature.

## Trade-offs accepted

A mirrored calendar can't be renamed from Kairos. The edit sheet says so ("Only a calendar made in
Kairos can be renamed"), rather than offering a field whose change would disappear.

## Revisit condition

If users ask to rename mirrored calendars, that's a provider write through Dev B's integrations,
decided in its own ADR.

## Consequences

SSD §4 FR-2 carries an amendment note pointing here. `updateSyncedCalendar` writes `name`, and the
calendar row's pencil opens `CalendarEditSheet`, which offers the name only for these calendars.
