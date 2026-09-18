/**
 * The board's events, read and written against the device's SQLite (ADR-002, FR-3, NFR-2).
 *
 * **This is the file `event-storage.ts` said would replace its body.** Every read and write here
 * is local and synchronous with respect to the network: PowerSync records each write in its CRUD
 * queue and `connector.ts` applies it upstream whenever there is a connection, which is what
 * lets the calendar work in full on a phone in airplane mode.
 *
 * It takes the database as an argument rather than reaching for `system.ts`'s singleton, so the
 * suite can hand it a fresh one per test. Everything lossy about crossing between a row and a
 * `StoredEvent` is in `mapping.ts`; what is here is the SQL and nothing else.
 */
import type { AbstractPowerSyncDatabase } from '@powersync/react-native';
import type { Calendar, OccurrenceOverride, StoredEvent } from '../calendar-store';
import type { CancelledRow, EventRow } from './mapping';
import {
  boardInstant,
  exdatesByEvent,
  formatInstant,
  parseAlerts,
  parseInstant,
  toEventWrite,
  toOverride,
  toOverridePayload,
  toStoredEvent,
} from './mapping';

/**
 * The colour an event is drawn in when its own calendar has not replicated yet.
 *
 * `calendar` and `event` replicate independently, so an event can land a moment before the row
 * that gives it a colour. Drawing it in the default rather than hiding it is the same trade
 * `mapping.ts` makes about a corrupt timestamp: an appointment the user cannot see is worse than
 * one drawn slightly wrong, and the colour corrects itself on the next read.
 */
const UNREPLICATED_COLOUR = '#3B82F6';

/** What a read of the device's calendar produced, and what it had to leave out. */
export interface SyncedRead {
  events: StoredEvent[];
  /** Rows that could not be placed in time. Reported so NFR-9 can say so rather than swallow it. */
  dropped: number;
}

/**
 * Every event on this device, in the order the board wants them.
 *
 * The calendar is joined **left**, deliberately — see `UNREPLICATED_COLOUR`. `homeZone` is the zone the
 * board is drawn in; an all-day event's dates, and its cancelled ones, are read in its own (ADR-008).
 */
export async function readSyncedEvents(
  db: AbstractPowerSyncDatabase,
  homeZone: string,
): Promise<SyncedRead> {
  const rows = await db.getAll<EventRow & { calendar_colour: string | null }>(
    `SELECT event.*, calendar.colour AS calendar_colour
       FROM event
       LEFT JOIN calendar ON calendar.id = event.calendar_id
      ORDER BY event.start_utc`,
  );

  const cancelled = exdatesByEvent(
    await db.getAll<CancelledRow>(
      'SELECT event_id, recurrence_id FROM event_exception WHERE cancelled = 1',
    ),
  );
  // Occurrences changed on their own (ADR-008 decision 3), read against their series below.
  const changed = new Map<string, { recurrence_id: string | null; override_payload: string }[]>();
  for (const it of await db.getAll<{
    event_id: string;
    recurrence_id: string | null;
    override_payload: string;
  }>(
    `SELECT event_id, recurrence_id, override_payload FROM event_exception
      WHERE coalesce(cancelled, 0) = 0 AND override_payload IS NOT NULL`,
  )) {
    changed.set(it.event_id, [...(changed.get(it.event_id) ?? []), it]);
  }

  const events: StoredEvent[] = [];
  let dropped = 0;
  for (const row of rows) {
    const event = toStoredEvent(row, row.calendar_colour ?? UNREPLICATED_COLOUR, homeZone);
    const exdates = cancelled.get(row.id)?.map(boardInstant(row, homeZone));
    const overrides = changed
      .get(row.id)
      ?.map((it) => toOverride(row, it.recurrence_id, it.override_payload, homeZone))
      .filter((it) => it !== null);
    if (event === null) {
      dropped += 1;
      continue;
    }
    events.push({
      ...event,
      ...(exdates === undefined ? {} : { exdates }),
      ...(overrides === undefined || overrides.length === 0 ? {} : { overrides }),
    });
  }
  return { events, dropped };
}

/**
 * Write an event and its cancelled and changed occurrences, as one transaction.
 *
 * **Update and insert are separate statements on purpose.** An upsert that replaced the row would
 * blank `etag`, `url` and `busy_status` — columns this client cannot author and the server or a
 * provider owns — and PowerSync would faithfully replicate that blanking upstream. Writing only
 * the columns `toEventWrite` names keeps them intact through an edit made on the phone. `rrule`
 * is one of those columns since #115, and an edit writes back the rule it read.
 *
 * **`calendarId` is where a new event goes, and an update ignores it** (#179). The editor has no
 * calendar row, so the caller always passes the default calendar; writing it on an update would
 * move another calendar's event into the default one on every edit.
 *
 * **`busy_status` is the same: set on a new event and never on an update.** A new all-day event
 * is `free` and a timed one `busy` (ADR-008 decision 2), so a birthday does not block its day;
 * after that it is the person's or the provider's, and a rename must not reset it.
 *
 * `exdates`, when given, becomes the series' set of cancelled occurrences (#116); left out, the
 * `event_exception` rows are not touched, so an ordinary edit cannot undo a cancellation that
 * replicated in while the sheet was open. `overrides` is the same for the occurrences changed one
 * at a time (ADR-008 decision 3): each is a row with an `override_payload`, updated in place where
 * one exists so its `(event_id, recurrence_id)` stays unique upstream and the provider's fields in
 * it survive (`toOverridePayload`).
 */
export async function saveSyncedEvent(
  db: AbstractPowerSyncDatabase,
  event: StoredEvent,
  calendarId: string,
  tz: string,
  exdates?: readonly number[],
  overrides?: readonly OccurrenceOverride[],
): Promise<void> {
  const row = toEventWrite(event, calendarId, tz);
  await db.writeTransaction(async (tx) => {
    const existing = await tx.getOptional<{ id: string }>('SELECT id FROM event WHERE id = ?', [
      row.id,
    ]);
    if (existing === null) {
      await tx.execute(
        `INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz, all_day, location, notes, rrule, alerts, alarm, colour, tags, busy_status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          row.id,
          row.calendar_id,
          row.title,
          row.start_utc,
          row.end_utc,
          row.tz,
          row.all_day,
          row.location,
          row.notes,
          row.rrule,
          row.alerts,
          row.alarm,
          row.colour,
          row.tags,
          row.all_day === 1 ? 'free' : 'busy',
        ],
      );
    } else {
      await tx.execute(
        `UPDATE event
            SET title = ?, start_utc = ?, end_utc = ?, tz = ?,
                all_day = ?, location = ?, notes = ?, rrule = ?, alerts = ?, alarm = ?,
                colour = ?, tags = ?
          WHERE id = ?`,
        [
          row.title,
          row.start_utc,
          row.end_utc,
          row.tz,
          row.all_day,
          row.location,
          row.notes,
          row.rrule,
          row.alerts,
          row.alarm,
          row.colour,
          row.tags,
          row.id,
        ],
      );
    }

    if (overrides !== undefined) {
      const rows = await tx.getAll<{
        id: string;
        recurrence_id: string | null;
        cancelled: number | null;
        override_payload: string | null;
      }>(
        'SELECT id, recurrence_id, cancelled, override_payload FROM event_exception WHERE event_id = ?',
        [row.id],
      );
      const wanted = new Map(overrides.map((it) => [it.at, it.patch]));
      for (const existing of rows) {
        if (existing.cancelled === 1) continue;
        const startMs = parseInstant(existing.recurrence_id);
        if (startMs === null || !wanted.has(startMs)) {
          await tx.execute('DELETE FROM event_exception WHERE id = ?', [existing.id]);
        }
      }
      for (const [at, patch] of wanted) {
        const existing = rows.find((it) => parseInstant(it.recurrence_id) === at);
        const payload = toOverridePayload(patch, existing?.override_payload ?? null);
        if (existing !== undefined) {
          await tx.execute(
            'UPDATE event_exception SET cancelled = 0, override_payload = ? WHERE id = ?',
            [payload, existing.id],
          );
        } else {
          await tx.execute(
            'INSERT INTO event_exception (id, event_id, recurrence_id, override_payload, cancelled) VALUES (uuid(),?,?,?,0)',
            [row.id, formatInstant(at), payload],
          );
        }
      }
    }

    if (exdates === undefined) return;
    // Compared as instants, not as text: a replicated row spells the same instant the way Postgres
    // does, and a string comparison would read it as a different occurrence.
    const rows = await tx.getAll<{ id: string; recurrence_id: string | null; cancelled: number }>(
      'SELECT id, recurrence_id, cancelled FROM event_exception WHERE event_id = ?',
      [row.id],
    );
    const wanted = new Set(exdates);
    for (const existing of rows) {
      const startMs = parseInstant(existing.recurrence_id);
      if (existing.cancelled === 1 && (startMs === null || !wanted.has(startMs))) {
        await tx.execute('DELETE FROM event_exception WHERE id = ?', [existing.id]);
      }
    }
    for (const startMs of wanted) {
      const existing = rows.find((it) => parseInstant(it.recurrence_id) === startMs);
      if (existing?.cancelled === 1) continue;
      // `(event_id, recurrence_id)` is unique upstream, so an occurrence that already has a row
      // is cancelled on that row; a second would be refused and the cancellation discarded.
      if (existing !== undefined) {
        // `0005` refuses a row that is both cancelled and changed, so the change goes with it.
        await tx.execute(
          'UPDATE event_exception SET cancelled = 1, override_payload = NULL WHERE id = ?',
          [existing.id],
        );
      } else {
        await tx.execute(
          'INSERT INTO event_exception (id, event_id, recurrence_id, cancelled) VALUES (uuid(),?,?,1)',
          [row.id, formatInstant(startMs)],
        );
      }
    }
  });
}

/** Delete an event; its reminders are columns on the row and go with it. */
export async function removeSyncedEvent(db: AbstractPowerSyncDatabase, id: string): Promise<void> {
  await db.execute('DELETE FROM event WHERE id = ?', [id]);
}

/**
 * Delete every event on this device.
 *
 * Through PowerSync's own tables, so each deletion is queued like any other and reaches the
 * account; `event_exception` rows go with their events upstream (`on delete cascade`), exactly as
 * they do for `removeSyncedEvent`.
 */
export async function clearSyncedEvents(db: AbstractPowerSyncDatabase): Promise<void> {
  await db.execute('DELETE FROM event');
}

/**
 * Move the reminders this device kept in the retired `event_local` sidecar onto their events,
 * once (ADR-008 decision 4, #153).
 *
 * Before `0005` a reminder never left the phone that set it, so this is the only copy there is,
 * and it is written to the row, which queues it for the account like any edit. **A row that
 * already carries reminders keeps them:** they reached the account from another device after this
 * one last wrote its sidecar, so they are the newer of the two. A sidecar with nothing in it
 * (every save wrote one) or with no event left (a previous account's, #106) moves nothing and
 * queues nothing. The sidecar is emptied in the same transaction, so a failure leaves it whole
 * for the next launch and a success never moves anything twice.
 */
export async function moveLocalReminders(db: AbstractPowerSyncDatabase): Promise<void> {
  await db.writeTransaction(async (tx) => {
    const held = await tx.getAll<{ id: string; alerts: string | null; alarm: number | null }>(
      'SELECT id, alerts, alarm FROM event_local',
    );
    for (const local of held) {
      const alerts = parseAlerts(local.alerts);
      if (alerts.length === 0 && local.alarm !== 1) continue;
      await tx.execute(
        `UPDATE event SET alerts = ?, alarm = ?
          WHERE id = ? AND coalesce(alerts, '[]') = '[]' AND coalesce(alarm, 0) = 0`,
        [JSON.stringify(alerts), local.alarm === 1 ? 1 : 0, local.id],
      );
    }
    if (held.length > 0) await tx.execute('DELETE FROM event_local');
  });
}

/**
 * Every calendar on this device, by name, for Settings to list (FR-13).
 *
 * `visible` replicates as 0/1; a null reads as shown, which is `0001_init.sql`'s default.
 */
export async function readCalendars(db: AbstractPowerSyncDatabase): Promise<Calendar[]> {
  const rows = await db.getAll<{
    id: string;
    name: string | null;
    colour: string | null;
    visible: number | null;
    account_connection_id: string | null;
  }>('SELECT id, name, colour, visible, account_connection_id FROM calendar ORDER BY name, id');
  return rows.map((row) => ({
    id: row.id,
    name: row.name ?? '',
    colour: row.colour ?? UNREPLICATED_COLOUR,
    visible: row.visible !== 0,
    ...(row.account_connection_id === null ? {} : { connectionId: row.account_connection_id }),
  }));
}

/**
 * Change a calendar's colour or visibility, and only the column asked for.
 *
 * Through PowerSync's own table, so the change is queued and reaches the account like an event
 * write does; `0002_rls_policies.sql` lets an owner update their own calendar.
 */
export async function updateSyncedCalendar(
  db: AbstractPowerSyncDatabase,
  id: string,
  change: Partial<Pick<Calendar, 'colour' | 'visible'>>,
): Promise<void> {
  const sets: string[] = [];
  const values: (string | number)[] = [];
  if (change.colour !== undefined) {
    sets.push('colour = ?');
    values.push(change.colour);
  }
  if (change.visible !== undefined) {
    sets.push('visible = ?');
    values.push(change.visible ? 1 : 0);
  }
  if (sets.length === 0) return;
  await db.execute(`UPDATE calendar SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
}

/**
 * The calendar a newly created event belongs to, or `null` if none has replicated.
 *
 * `event.calendar_id` is `NOT NULL` in `0001_init.sql`, so this is the one thing a create needs
 * that the editor cannot supply. **Ordered by id rather than left to SQLite**, so a device with
 * several calendars puts every new event in the same one across launches instead of wherever the
 * query planner happened to look first. Picking a calendar properly is FR-9's multi-calendar UI,
 * which is P3; this is the smallest honest answer until then.
 */
export async function defaultCalendarId(db: AbstractPowerSyncDatabase): Promise<string | null> {
  const row = await db.getOptional<{ id: string }>('SELECT id FROM calendar ORDER BY id LIMIT 1');
  return row?.id ?? null;
}
