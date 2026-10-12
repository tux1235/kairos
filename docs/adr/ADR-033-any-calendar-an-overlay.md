# ADR-033 — Any calendar can be an overlay, and back

- **Status:** Accepted. The owner decided on #655 (2026-10-12) and waived the all-three sign-off
  on `0026` and the `openapi.yaml` change ("no need for sign off").
- **Date:** 2026-10-12
- **Deciders:** the owner
- **Related:** SSD D-3, FR-2, FR-10, ADR-026, issues #655, #470, #458

## Context

#470 made an overlay a subscribed feed and nothing else: the client marked every
`source = 'ics'` calendar as one, and `shared_busy_events` (`0019`) left feeds out. Nothing
could switch it. That meant an imported timetable could never be drawn as somebody else's
schedule, and a subscribed feed that really is the person's own (a work rota they follow) could
never count as their time.

## Decision

1. **Being an overlay is a setting of the calendar,** `calendar.overlay boolean not null default
false` (`0026`), synced like `visible` and `colour`. It follows the person to every device,
   and the server keeps to it.
2. **Every feed stays an overlay, and nothing else becomes one:** the migration sets `overlay`
   where `source = 'ics'`. `POST /v1/calendars/subscriptions` takes `overlay`, default `true`.
3. **An overlay is left out wherever a feed was:** the editor's clashes, D-4 free time, the
   radar, and shared free/busy (`shared_busy_events` now checks `not calendar.overlay`).
4. **The client switches it** on the calendar's settings, and Subscribe and Import offer it.
   `Calendar.overlay` is in the contract's response but not listed as required, so the change
   is additive (no `info.version` bump).

## Why

The owner asked for it ("every calendar should be able to be turned into an overlay and back").
A synced column is the only place both phones and the server read the same answer from. A
device-only setting would give each phone its own, and the server's free/busy would still guess
by `source`.

## Trade-offs accepted

- **A writable calendar can be an overlay.** Its events are still editable; they are only drawn
  and counted as somebody else's. Whether the editor should offer an overlay as the place for a
  new event is the client's call (#655's client half).
- **No sign-off.** The owner waived it for this change only; CLAUDE.md §2 still holds for the
  next one.

## Revisit condition

If people switch a calendar to an overlay to hide it from clashes rather than to mark it as
someone else's, the switch is doing two jobs, and "don't count as busy" wants its own setting.

## Consequences

- `0026` must be applied live **before** the API carrying it is deployed: `listCalendars` selects
  the column, and subscribing writes it.
- The client's device schema gets `overlay`, read in place of `source = 'ics'`. A null (a device
  that has not seen the column yet) still reads `source = 'ics'`.
- **The client** switches it on the calendar's edit sheet, sends it from Subscribe (on by
  default), and Import ends its calendar list in **New overlay calendar**: a calendar made on the
  device as an overlay, named after the file, and imported into once the server knows it (the
  import retries a 404 for up to 10 s while the new row is on the sync queue). An ordinary new
  calendar's insert leaves the column out, so it is the same write it was before `0026`.
- The editor still offers a writable overlay as the place for a new event; nothing has asked
  otherwise.
