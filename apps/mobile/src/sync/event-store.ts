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
import type { StoredEvent } from '../calendar-store';
import type { EventRow } from './mapping';
import { toEventWrite, toLocalWrite, toStoredEvent } from './mapping';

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
 * The calendar is joined **left**, deliberately — see `UNREPLICATED_COLOUR`. `event_local` is too,
 * because the sidecar only exists for events this device has set a reminder on.
 */
export async function readSyncedEvents(db: AbstractPowerSyncDatabase): Promise<SyncedRead> {
  const rows = await db.getAll<EventRow & { calendar_colour: string | null }>(
    `SELECT event.*,
            calendar.colour AS calendar_colour,
            event_local.alerts AS local_alerts,
            event_local.alarm AS local_alarm
       FROM event
       LEFT JOIN calendar ON calendar.id = event.calendar_id
       LEFT JOIN event_local ON event_local.id = event.id
      ORDER BY event.start_utc`,
  );

  const events: StoredEvent[] = [];
  let dropped = 0;
  for (const row of rows) {
    const sidecar = row as unknown as { local_alerts: string | null; local_alarm: number | null };
    const event = toStoredEvent(
      row,
      { id: row.id, alerts: sidecar.local_alerts, alarm: sidecar.local_alarm ?? 0 },
      row.calendar_colour ?? UNREPLICATED_COLOUR,
    );
    if (event === null) dropped += 1;
    else events.push(event);
  }
  return { events, dropped };
}

/**
 * Write an event and its sidecar, as one transaction.
 *
 * **Update and insert are separate statements on purpose.** An upsert that replaced the row would
 * blank `etag`, `url` and `busy_status` — columns this client cannot author and the server or a
 * provider owns — and PowerSync would faithfully replicate that blanking upstream. Writing only
 * the columns `toEventWrite` names keeps them intact through an edit made on the phone. `rrule`
 * is one of those columns since #115, and an edit writes back the rule it read.
 */
export async function saveSyncedEvent(
  db: AbstractPowerSyncDatabase,
  event: StoredEvent,
  calendarId: string,
  tz: string,
): Promise<void> {
  const row = toEventWrite(event, calendarId, tz);
  const local = toLocalWrite(event);
  await db.writeTransaction(async (tx) => {
    const existing = await tx.getOptional<{ id: string }>('SELECT id FROM event WHERE id = ?', [
      row.id,
    ]);
    if (existing === null) {
      await tx.execute(
        `INSERT INTO event (id, calendar_id, title, start_utc, end_utc, tz, all_day, location, notes, rrule)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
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
        ],
      );
    } else {
      await tx.execute(
        `UPDATE event
            SET calendar_id = ?, title = ?, start_utc = ?, end_utc = ?, tz = ?,
                all_day = ?, location = ?, notes = ?, rrule = ?
          WHERE id = ?`,
        [
          row.calendar_id,
          row.title,
          row.start_utc,
          row.end_utc,
          row.tz,
          row.all_day,
          row.location,
          row.notes,
          row.rrule,
          row.id,
        ],
      );
    }

    // The sidecar is local-only, so replacing it whole costs nothing upstream and keeps the two
    // from ever disagreeing about an event's reminders.
    await tx.execute('DELETE FROM event_local WHERE id = ?', [local.id]);
    await tx.execute('INSERT INTO event_local (id, alerts, alarm) VALUES (?,?,?)', [
      local.id,
      local.alerts,
      local.alarm,
    ]);
  });
}

/**
 * Delete an event and the reminders that belong to it.
 *
 * The sidecar goes in the same transaction rather than relying on a cascade: `event_local` is
 * local-only and has no foreign key to cascade through, so a row left behind would silently
 * re-attach itself to the next event minted with the same id.
 */
export async function removeSyncedEvent(db: AbstractPowerSyncDatabase, id: string): Promise<void> {
  await db.writeTransaction(async (tx) => {
    await tx.execute('DELETE FROM event WHERE id = ?', [id]);
    await tx.execute('DELETE FROM event_local WHERE id = ?', [id]);
  });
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
