# ADR-013 — A calendar is made in the app, and an event names the one it is in

- **Status:** Accepted 2026-09-21
- **Date:** 2026-09-21
- **Deciders:** Dev A (`matija-tusek`, found and built on #236); the owner took the scope decision
  in the assistant session that wrote this, after the gap was put to them as a spec question
  rather than a bug
- **Related:** FR-2 (multi-calendar management), FR-13 (colour and categorisation), ADR-010;
  #164, #179, #223, #236; SSD §5.1

## Context

FR-2 reads "Multiple accounts, per-calendar visibility toggles, colours, and read/write
designation". It never says a user may **create** a calendar, or **choose** which calendar an
event goes into. Neither is in the deferred list (§5.3) or the out-of-scope list (§3.3), so this
is a gap in the specification rather than a deferral — and it went unnoticed because every
calendar so far arrived by Google mirroring, where both questions are answered by the provider.

What shipped as a result:

- **No way to create a calendar.** No `createCalendar` in the client, `packages/db` or
  `services/api`; the OpenAPI has only `GET /v1/calendars`. Calendar rows were written in exactly
  one place, `upsertGoogleCalendars`.
- **No way to assign an event to a calendar.** Every event created on a device went to
  `defaultCalendarId` — `SELECT id FROM calendar ORDER BY id LIMIT 1`, the lowest uuid. The
  editor had no row for it; `EventEditor` took a `calendarColour` for display and never a
  calendar to write to.

Together these made multi-calendar support display-only: #164 shipped per-calendar colour and
visibility for calendars nobody could create or target, and `Colour`'s zero read "Calendar
colour" while naming a calendar the reader had no way to choose. It also blocked #72's device
pass, which needs an import target distinct from its export source, because re-importing into the
same calendar duplicates every event (#223).

Found 2026-09-21, during #72's device pass, by a user asking how to make a calendar.

## Decision

1. **Both are in scope for FR-2, and SSD §5.1 is amended to say so.** The requirement's own words
   ("multi-calendar management") cannot be met by a product where calendars can be neither made
   nor chosen. This is a clarification of FR-2, not a new requirement, and it carries no phase
   change: it is P3 work under the phase FR-2 already belongs to.

2. **A calendar is created client-side and replicated, with no endpoint and no migration.** The
   PowerSync upload connector is table-agnostic (`apps/mobile/src/sync/connector.ts` applies each
   CRUD entry with `supabase.from(op.table)`), `calendar` is already in the client schema, and
   `0002_rls_policies.sql`'s `calendar_all_own` is `for all ... with check (owner_id =
auth.uid())` — an owner may already insert their own row. `source` is written as `'local'`
   explicitly rather than left to the column default, because the local row is what the board
   reads until the insert replicates back.

   **This is why the change crosses no seam.** `packages/contracts` and `packages/db` are
   untouched, so it needs no all-three sign-off, and Dev B and Dev C are not blocked on it.

3. **The editor names the calendar, above `Colour`.** `EventDraft` gains `calendarId: string |
null`, where `null` means "whichever the store picks" and reads as `Default`. The row sits at
   the head of the group that already holds Colour and Tags, because `Colour`'s zero defers to it
   — naming the calendar immediately above is what makes that zero legible. Unlike its
   neighbours it is not gated on `canColourAndTag`: a calendar is choosable wherever calendars
   exist, whether or not this store can keep an event's own colour.

4. **Only writable calendars are offered.** A mirrored calendar with `writable = false` refuses
   the write at the provider, so offering it would take the choice and lose the event on the next
   push — the silent failure NFR-9 forbids. The caller filters, because only the store knows
   which is which. `defaultCalendarId` skips them for the same reason, and a calendar whose
   `writable` has not replicated yet is treated as writable rather than refused, the way `visible`
   already reads a null as its column default.

5. **`calendar_id` is written on an update only when the event names a calendar.** #179 removed it
   from the `UPDATE` deliberately: the caller passed the _default_ calendar on every save, so
   writing it moved a second calendar's event into the first on any edit. That premise is now
   gone — an event that names a calendar is being moved on purpose — but the protection is kept
   for any caller still saving with the fallback in hand.

6. **Per-event colour stays.** Making colour a calendar-only property was raised and rejected: it
   is FR-13's own wording ("per-calendar **and per-event** colours"), it shipped in #164, and it
   reaches `packages/contracts` (ADR-010) and `packages/db` (`0006`) — a three-stream reversal of
   working, signed-off work to remove one row from one sheet.

7. **`defaultCalendarId` orders by name, not by id.** It is the first calendar Settings lists,
   which is something a reader can see; the lowest uuid is not.

## Revisit condition

**Reopen decision 2 (no endpoint) the moment a client that is not PowerSync-backed has to create
a calendar** — the responsive web app is the one on the roadmap (ADR-001, ADR-004). At that point
the replication path is no longer shared, and `POST /v1/calendars` stops being scope the client
can avoid and starts being the honest place for the rule.

**Reopen decision 3 (the row's place) if a second thing an event belongs to ever appears** — a
task list (FR-14, P5), a schedule overlay (D-3). Two "which container is this in" rows at the head
of a group about colour and tags would be a group about two different questions, and the editor
would want a container group of its own.

## Consequences

- A signed-in user can make a calendar from Settings -> Calendar, name it and colour it in one
  sheet, and put any event in it. #72's device pass is unblocked: a spare import target can be
  made in the app instead of at calendar.google.com.
- `Calendar` (the client type) gains `writable`, which `readCalendars` now selects. Every
  construction site must state it; there is no default, so a new mirrored source cannot forget it.
- An event can now move between calendars, including between a local calendar and a mirrored one.
  **Moving an event into a mirrored calendar pushes it to that provider**, and moving it out does
  not delete it there — that is `google-sync.ts`'s business (#157) and is not addressed here.
- Nothing is offered to a signed-out device: a calendar is an account's row, and a device
  calendar has none. Settings hides the control rather than failing on press, the condition
  import/export is already under.

## Trade-offs and what was rejected

- **A `POST /v1/calendars` endpoint.** Rejected: it would put a frozen-surface change (OpenAPI,
  all three sign-offs) and a `services/api` handler (Dev B's) in front of work the client can do
  through a replication path that already exists and an RLS policy that already permits it. The
  endpoint becomes worth having when the web client needs it without PowerSync, and not before.
- **Deleting or renaming a calendar.** Not built and not specified. Renaming is a one-column
  update the store could already do; deleting has to answer what happens to the events in it,
  which is a product question nobody has asked yet. Named here rather than invented (CLAUDE.md
  §4). **Deleting was answered on 2026-09-23 — see the amendment below.** Renaming still is not.

## Amendment 2026-09-23 — deleting a calendar (#239)

The owner's decision, relayed on #239: **a deleted calendar takes its events with it**, and the
confirmation names the count (`Delete Test and 3 events`), the rule `ClearCalendarSheet` set.
Refusing while it held events was rejected because there is no way to empty one calendar; moving
the events elsewhere was rejected as the most to build for the rarest need.

1. **Only a calendar the user made is deletable** — `deletableCalendars` in `calendar-store.tsx`.
   Not a mirrored one, which leaves with its account (#212) and would otherwise come back on a
   rediscovery or diverge from the provider. **Not the account's own Personal** either: its id is
   the account's, and `ensureDefaultCalendar` upserts it on every sign-in and token refresh, so a
   delete would only empty it and bring it back. The screen says both, rather than leaving the
   rows out with no explanation.
2. **Client-side and replicated, like creating one** — decision 2 above holds unchanged.
   `calendar_all_own` already admits the owner's delete. The events are deleted on the device in the
   same transaction, events first, rather than left to `0001_init.sql`'s cascade, which runs
   upstream and would leave them drawn here until it replicated back.
3. **A draft naming a calendar that has since gone is saved to the default calendar** rather than
   written to a calendar the account would refuse on upload, which would lose it.
4. **Choose, then confirm, in one sheet** (`DeleteCalendarSheet`), opened by `Delete a calendar`
   beside `New calendar`. Shaped through Impeccable; the list rows were left at their three controls.

- **A "Default" row in the picker.** Rejected: "whichever the store picks" is not a choice a
  reader can hold, and an event on a calendar they cannot name is the thing this row exists to
  fix. Until one is chosen the row reads `Default` and no row is selected.
- **Creating a calendar with a name only, colouring it afterwards** through the existing
  `CalendarColourSheet`. Rejected by the owner: the colour is what the board will draw and what
  `Calendar colour` defers to, so leaving it to a second visit creates the calendar in a blue
  nobody chose.
