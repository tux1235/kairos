/**
 * The synced event store, against a real SQLite (`vitest.config.ts`'s `@powersync/node` alias).
 *
 * **The point of running real SQL here is that the queries are the thing most likely to be
 * wrong.** `schema.ts` is a mirror of `0001_init.sql` rather than a design, and a mirror can be
 * wrong in ways no hand-written fake would catch — a column that does not exist, a join that
 * drops rows, an upsert that clobbers a column the server owns. Each of those is a test below.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/react-native';
import type { AbstractPowerSyncDatabase } from '@powersync/react-native';
import { schema } from '../src/sync/schema';
import {
  createSyncedCalendar,
  deleteSyncedCalendar,
  defaultCalendarId,
  moveLocalReminders,
  readCalendars,
  readSyncedEvents,
  saveSyncedEvent,
  updateSyncedCalendar,
} from '../src/sync/event-store';
import type { StoredEvent } from '../src/calendar-store';

let db: AbstractPowerSyncDatabase;
let directory: string;

/** A fresh database file per test — the suite's equivalent of a phone nobody has used. */
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'kairos-sync-'));
  db = new PowerSyncDatabase({
    schema,
    database: { dbFilename: 'kairos.sqlite', dbLocation: directory },
  });
  await db.init();
});

afterEach(async () => {
  await db.close();
  rmSync(directory, { recursive: true, force: true });
});

/** A replicated calendar, as PowerSync would have put it there. */
async function seedCalendar(id: string, colour: string): Promise<void> {
  await db.execute(
    'INSERT INTO calendar (id, owner_id, name, colour, visible) VALUES (?,?,?,?,1)',
    [id, 'user-1', 'Personal', colour],
  );
}

async function seedEvent(row: Record<string, string | number | null>): Promise<void> {
  const columns = Object.keys(row);
  await db.execute(
    `INSERT INTO event (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
    Object.values(row),
  );
}

function draft(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 'e1',
    title: 'Standup',
    startMs: Date.UTC(2026, 8, 11, 9, 0),
    endMs: Date.UTC(2026, 8, 11, 9, 15),
    allDay: false,
    colour: '#3B82F6',
    location: '',
    notes: '',
    alerts: [],
    alarm: false,
    ownColour: null,
    tags: [],
    rrule: null,
    ...overrides,
  };
}

describe('reading the device calendar', () => {
  it('reads a replicated row back as the event the board draws', async () => {
    await seedCalendar('c1', '#10B981');
    await seedEvent({
      id: 'e1',
      calendar_id: 'c1',
      title: 'Standup',
      start_utc: '2026-09-11T09:00:00Z',
      end_utc: '2026-09-11T09:15:00Z',
      tz: 'Europe/Zagreb',
      all_day: 0,
      location: 'Kitchen',
      notes: 'bring the board',
    });

    const { events, dropped } = await readSyncedEvents(db, 'Europe/Zagreb');

    expect(dropped).toBe(0);
    expect(events).toEqual([
      {
        id: 'e1',
        calendarId: 'c1',
        title: 'Standup',
        startMs: Date.UTC(2026, 8, 11, 9, 0),
        endMs: Date.UTC(2026, 8, 11, 9, 15),
        allDay: false,
        // The owning calendar's, this event not having chosen a colour of its own (ADR-010).
        colour: '#10B981',
        location: 'Kitchen',
        notes: 'bring the board',
        alerts: [],
        alarm: false,
        ownColour: null,
        tags: [],
        rrule: null,
      },
    ]);
  });

  it('carries the alerts and the alarm from the event row (ADR-008)', async () => {
    await seedCalendar('c1', '#3B82F6');
    // An `integer[]` arrives the way PowerSync replicates every Postgres array: as JSON text.
    await seedEvent({
      id: 'e1',
      calendar_id: 'c1',
      title: 'Dentist',
      start_utc: '2026-09-11T09:00:00Z',
      end_utc: '2026-09-11T10:00:00Z',
      tz: 'Europe/Zagreb',
      alerts: '[10,60]',
      alarm: 1,
    });

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');

    expect(events[0]?.alerts).toEqual([10, 60]);
    expect(events[0]?.alarm).toBe(true);
  });

  it("carries the event's own colour and tags from the row (ADR-010)", async () => {
    await seedCalendar('c1', '#3B82F6');
    // `text[]` replicates as JSON text, the way `alerts` does; `event.colour` and the calendar's
    // are two different columns, and the join has to keep them apart.
    await seedEvent({
      id: 'e1',
      calendar_id: 'c1',
      title: 'Revision',
      start_utc: '2026-09-11T09:00:00Z',
      end_utc: '2026-09-11T10:00:00Z',
      tz: 'Europe/Zagreb',
      colour: '#16A34A',
      tags: '["Exam","Maths"]',
    });

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');

    expect(events[0]?.ownColour).toBe('#16A34A');
    expect(events[0]?.tags).toEqual(['Exam', 'Maths']);
    // Drawn in its own colour, not the calendar's it belongs to.
    expect(events[0]?.colour).toBe('#16A34A');
  });

  it("draws each event in its own colour, and the rest in their calendar's (ADR-010)", async () => {
    // The bug this is here for: a coloured event read back in its calendar's colour instead,
    // so a colour set on one phone was in the editor on the other but never on the board.
    await seedCalendar('c1', '#3B82F6');
    for (const [id, colour] of [
      ['own', '#16A34A'],
      ['inherits', null],
    ] as const) {
      await seedEvent({
        id,
        calendar_id: 'c1',
        title: id,
        start_utc: '2026-09-11T09:00:00Z',
        end_utc: '2026-09-11T10:00:00Z',
        tz: 'Europe/Zagreb',
        colour,
      });
    }

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');

    expect(events.map((it) => [it.id, it.colour])).toEqual([
      ['own', '#16A34A'],
      ['inherits', '#3B82F6'],
    ]);
  });

  it('keeps an event whose calendar has not replicated yet, rather than hiding it', async () => {
    // The two tables replicate independently, so an event can land a moment before its calendar.
    // A plain JOIN would make the event invisible until the calendar caught up — a calendar
    // silently missing an appointment, which is the one failure NFR-2 cannot have.
    await seedEvent({
      id: 'e1',
      calendar_id: 'c-not-here-yet',
      title: 'Orphan',
      start_utc: '2026-09-11T09:00:00Z',
      end_utc: '2026-09-11T10:00:00Z',
      tz: 'Europe/Zagreb',
    });

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');

    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe('Orphan');
  });

  it('drops a row it cannot place in time, and says how many', async () => {
    await seedCalendar('c1', '#3B82F6');
    await seedEvent({
      id: 'bad',
      calendar_id: 'c1',
      title: 'Corrupt',
      start_utc: 'not-a-timestamp',
      end_utc: '2026-09-11T10:00:00Z',
      tz: 'Europe/Zagreb',
    });

    const { events, dropped } = await readSyncedEvents(db, 'Europe/Zagreb');

    expect(events).toEqual([]);
    expect(dropped).toBe(1);
  });

  it('orders events by when they start', async () => {
    await seedCalendar('c1', '#3B82F6');
    await seedEvent({
      id: 'late',
      calendar_id: 'c1',
      title: 'Late',
      start_utc: '2026-09-11T17:00:00Z',
      end_utc: '2026-09-11T18:00:00Z',
      tz: 'Europe/Zagreb',
    });
    await seedEvent({
      id: 'early',
      calendar_id: 'c1',
      title: 'Early',
      start_utc: '2026-09-11T08:00:00Z',
      end_utc: '2026-09-11T09:00:00Z',
      tz: 'Europe/Zagreb',
    });

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');

    expect(events.map((event) => event.title)).toEqual(['Early', 'Late']);
  });
});

describe('writing to the device calendar', () => {
  it('saves an event and reads it back through the same store', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(db, draft({ title: 'Lunch' }), 'c1', 'Europe/Zagreb');
    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');

    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe('Lunch');
  });

  it('writes the zone it was authored in, because the column cannot be null', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(db, draft(), 'c1', 'Europe/Zagreb');

    const row = await db.get<{ tz: string }>('SELECT tz FROM event WHERE id = ?', ['e1']);
    expect(row.tz).toBe('Europe/Zagreb');
  });

  it('updates an event in place rather than adding a second one', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(db, draft({ title: 'First' }), 'c1', 'Europe/Zagreb');
    await saveSyncedEvent(db, draft({ title: 'Second' }), 'c1', 'Europe/Zagreb');

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');
    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe('Second');
  });

  it('saves the recurrence rule, and changes it when the Repeat row does (FR-5)', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(db, draft({ rrule: 'FREQ=WEEKLY' }), 'c1', 'Europe/Zagreb');
    expect((await readSyncedEvents(db, 'Europe/Zagreb')).events[0]?.rrule).toBe('FREQ=WEEKLY');

    await saveSyncedEvent(db, draft({ rrule: null }), 'c1', 'Europe/Zagreb');
    const row = await db.get<{ rrule: string | null }>('SELECT rrule FROM event WHERE id = ?', [
      'e1',
    ]);
    expect(row.rrule).toBeNull();
  });

  it('leaves the columns the server owns alone when it updates one', async () => {
    // The editor cannot mint an etag, so a save that blanked it would destroy a provider's row on
    // the next sync. An upsert that replaced the whole row would do exactly that. A rule the
    // Repeat row cannot express comes through untouched too: the edit carries it as it was read.
    await seedCalendar('c1', '#3B82F6');
    await seedEvent({
      id: 'e1',
      calendar_id: 'c1',
      title: 'Weekly',
      start_utc: '2026-09-11T09:00:00Z',
      end_utc: '2026-09-11T09:15:00Z',
      tz: 'Europe/Zagreb',
      rrule: 'FREQ=WEEKLY;BYDAY=FR',
      etag: 'server-etag-1',
    });

    const [read] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;
    await saveSyncedEvent(db, { ...read!, title: 'Weekly, renamed' }, 'c1', 'Europe/Zagreb');

    const row = await db.get<{ title: string; rrule: string; etag: string }>(
      'SELECT title, rrule, etag FROM event WHERE id = ?',
      ['e1'],
    );
    expect(row.title).toBe('Weekly, renamed');
    expect(row.rrule).toBe('FREQ=WEEKLY;BYDAY=FR');
    expect(row.etag).toBe('server-etag-1');
  });

  it('saves a new all-day event as free and a new timed one as busy (ADR-008)', async () => {
    // A birthday must not block its day in free/busy, and the P4 solver reads free/busy.
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(db, draft({ id: 'day', allDay: true }), 'c1', 'Europe/Zagreb');
    await saveSyncedEvent(db, draft({ id: 'timed' }), 'c1', 'Europe/Zagreb');

    const rows = await db.getAll<{ id: string; busy_status: string }>(
      'SELECT id, busy_status FROM event ORDER BY id',
    );
    expect(rows).toEqual([
      { id: 'day', busy_status: 'free' },
      { id: 'timed', busy_status: 'busy' },
    ]);
  });

  it('leaves busy or free alone on an edit, which is not a new event', async () => {
    // Somebody who marked their holiday busy keeps it busy when they rename it.
    await seedCalendar('c1', '#3B82F6');
    await seedEvent({
      id: 'e1',
      calendar_id: 'c1',
      title: 'Holiday',
      start_utc: '2026-09-10T22:00:00Z',
      end_utc: '2026-09-11T22:00:00Z',
      tz: 'Europe/Zagreb',
      all_day: 1,
      busy_status: 'busy',
    });

    const [read] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;
    await saveSyncedEvent(db, { ...read!, title: 'Holiday, Split' }, 'c1', 'Europe/Zagreb');

    const row = await db.get<{ busy_status: string }>(
      'SELECT busy_status FROM event WHERE id = ?',
      ['e1'],
    );
    expect(row.busy_status).toBe('busy');
  });

  it('puts a new event in the calendar it is given', async () => {
    await seedCalendar('c1', '#3B82F6');
    await seedCalendar('c2', '#10B981');

    await saveSyncedEvent(db, draft(), 'c2', 'Europe/Zagreb');

    const row = await db.get<{ calendar_id: string }>(
      'SELECT calendar_id FROM event WHERE id = ?',
      ['e1'],
    );
    expect(row.calendar_id).toBe('c2');
  });

  it('leaves an edited event in its own calendar, not the one a new event would go to (#179)', async () => {
    // The editor has no calendar row, so the caller passes the default calendar on every save.
    // An update that wrote it would move a second calendar's event into the first on any edit.
    await seedCalendar('c1', '#3B82F6');
    await seedCalendar('c2', '#10B981');
    await seedEvent({
      id: 'e1',
      calendar_id: 'c2',
      title: 'Standup',
      start_utc: '2026-09-11T09:00:00Z',
      end_utc: '2026-09-11T09:15:00Z',
      tz: 'Europe/Zagreb',
    });

    const [read] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;
    await saveSyncedEvent(db, { ...read!, title: 'Standup, renamed' }, 'c1', 'Europe/Zagreb');

    const [edited] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;
    expect(edited?.title).toBe('Standup, renamed');
    expect(edited?.calendarId).toBe('c2');
    expect(edited?.colour).toBe('#10B981');
  });

  it('moves an event to the calendar it now names (#236)', async () => {
    // The other half of #179: an event that *names* a calendar is being moved deliberately, and
    // the editor is the thing that names it. Without this the picker would take the choice and
    // leave the event where it was.
    await seedCalendar('c1', '#3B82F6');
    await seedCalendar('c2', '#10B981');
    await seedEvent({
      id: 'e1',
      calendar_id: 'c2',
      title: 'Standup',
      start_utc: '2026-09-11T09:00:00Z',
      end_utc: '2026-09-11T09:15:00Z',
      tz: 'Europe/Zagreb',
    });

    await saveSyncedEvent(db, draft({ calendarId: 'c1' }), 'c1', 'Europe/Zagreb');

    const [moved] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;
    expect(moved?.calendarId).toBe('c1');
    // And it is drawn in its new calendar's colour, having no colour of its own.
    expect(moved?.colour).toBe('#3B82F6');
  });

  it('writes the alerts and the alarm onto the row, so they reach the account (ADR-008)', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(db, draft({ alerts: [15, 60], alarm: true }), 'c1', 'Europe/Zagreb');

    const row = await db.get<{ alerts: string; alarm: number }>(
      'SELECT alerts, alarm FROM event WHERE id = ?',
      ['e1'],
    );
    expect(row).toEqual({ alerts: '[15,60]', alarm: 1 });
    // Through the upload queue, which a local-only table never entered — the whole point of 0005.
    const queued = await db.getAll<{ data: string }>('SELECT data FROM ps_crud');
    expect(queued.some((it) => it.data.includes('"alerts":"[15,60]"'))).toBe(true);
  });

  it('writes the colour and tags onto the row, so they reach the account (ADR-010)', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(
      db,
      draft({ ownColour: '#16A34A', tags: ['Exam', 'Maths'] }),
      'c1',
      'Europe/Zagreb',
    );

    const row = await db.get<{ colour: string; tags: string }>(
      'SELECT colour, tags FROM event WHERE id = ?',
      ['e1'],
    );
    expect(row).toEqual({ colour: '#16A34A', tags: '["Exam","Maths"]' });
    const queued = await db.getAll<{ data: string }>('SELECT data FROM ps_crud');
    expect(queued.some((it) => it.data.includes('"colour":"#16A34A"'))).toBe(true);
  });

  it('takes a colour and tags away on an edit that clears them', async () => {
    // The insert and the update name their columns separately, so a column added to one and not
    // the other looks right until somebody edits the event.
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(
      db,
      draft({ ownColour: '#16A34A', tags: ['Exam'] }),
      'c1',
      'Europe/Zagreb',
    );
    await saveSyncedEvent(db, draft({ ownColour: null, tags: [] }), 'c1', 'Europe/Zagreb');

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');
    expect(events[0]?.ownColour).toBeNull();
    expect(events[0]?.tags).toEqual([]);
  });

  it('clears reminders on an edit that takes them away', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(db, draft({ alerts: [15], alarm: true }), 'c1', 'Europe/Zagreb');
    await saveSyncedEvent(db, draft({ alerts: [], alarm: false }), 'c1', 'Europe/Zagreb');

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');
    expect(events[0]?.alerts).toEqual([]);
    expect(events[0]?.alarm).toBe(false);
  });
});

/**
 * What a device already holds in the retired `event_local` sidecar (ADR-008 decision 4).
 *
 * Before 0005 a reminder lived only on the phone that set it. #153's criterion is that it moves
 * onto the row once, without loss, so the person keeps every reminder they set.
 */
describe('moving reminders off the retired sidecar', () => {
  async function seedStandup(extra: Record<string, string | number | null> = {}): Promise<void> {
    await seedCalendar('c1', '#3B82F6');
    await seedEvent({
      id: 'e1',
      calendar_id: 'c1',
      title: 'Standup',
      start_utc: '2026-09-11T09:00:00Z',
      end_utc: '2026-09-11T09:15:00Z',
      tz: 'Europe/Zagreb',
      ...extra,
    });
  }

  async function sidecar(id: string, alerts: string, alarm: number): Promise<void> {
    await db.execute('INSERT INTO event_local (id, alerts, alarm) VALUES (?,?,?)', [
      id,
      alerts,
      alarm,
    ]);
  }

  it('puts them on the event row, queues that for the account, and empties the sidecar', async () => {
    await seedStandup();
    await sidecar('e1', '[10,60]', 1);

    await moveLocalReminders(db);

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');
    expect(events[0]?.alerts).toEqual([10, 60]);
    expect(events[0]?.alarm).toBe(true);
    const queued = await db.getAll<{ data: string }>('SELECT data FROM ps_crud');
    expect(queued.some((it) => it.data.includes('"alerts":"[10,60]"'))).toBe(true);
    expect(await db.getAll('SELECT id FROM event_local')).toEqual([]);
  });

  it('keeps reminders the row already carries, set on another device since', async () => {
    // The row's are newer: they reached the account after this phone last wrote its sidecar.
    await seedStandup({ alerts: '[5]', alarm: 0 });
    await sidecar('e1', '[10,60]', 1);

    await moveLocalReminders(db);

    const { events } = await readSyncedEvents(db, 'Europe/Zagreb');
    expect(events[0]?.alerts).toEqual([5]);
    expect(events[0]?.alarm).toBe(false);
    expect(await db.getAll('SELECT id FROM event_local')).toEqual([]);
  });

  it('queues nothing for a sidecar with no reminder in it, or with no event left', async () => {
    // Every save wrote a sidecar, reminder or not, and a sign-out left the previous account's
    // behind (#106). Neither holds anything to keep, and neither should cost an upload.
    await seedStandup();
    await sidecar('e1', '[]', 0);
    await sidecar('gone', '[15]', 1);
    // Seeding the event queued its own insert; only what the move adds is under test.
    const before = await db.getAll('SELECT id FROM ps_crud');

    await moveLocalReminders(db);

    expect(await db.getAll('SELECT id FROM ps_crud')).toEqual(before);
    expect(await db.getAll('SELECT id FROM event_local')).toEqual([]);
  });
});

/**
 * Occurrences cancelled one at a time (#116), as `event_exception` rows with `cancelled` set —
 * the defined columns only, so no `override_payload` shape has to be agreed first.
 */
describe('cancelled occurrences', () => {
  const WEEK = 7 * 86_400_000;
  const series = () => draft({ rrule: 'FREQ=WEEKLY' });
  const second = Date.UTC(2026, 8, 18, 9, 0);
  const third = second + WEEK;

  async function exceptions() {
    return db.getAll<{ event_id: string; recurrence_id: string; cancelled: number }>(
      'SELECT event_id, recurrence_id, cancelled FROM event_exception ORDER BY recurrence_id',
    );
  }

  it('writes one cancelled row per occurrence, and reads them back onto the series', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb', [second, third]);

    expect(await exceptions()).toEqual([
      { event_id: 'e1', recurrence_id: '2026-09-18T09:00:00.000Z', cancelled: 1 },
      { event_id: 'e1', recurrence_id: '2026-09-25T09:00:00.000Z', cancelled: 1 },
    ]);
    expect((await readSyncedEvents(db, 'Europe/Zagreb')).events[0]?.exdates).toEqual([
      second,
      third,
    ]);
  });

  it('replaces the set when given one, and leaves it alone when not', async () => {
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb', [second, third]);

    await saveSyncedEvent(db, { ...series(), title: 'Renamed' }, 'c1', 'Europe/Zagreb');
    expect((await readSyncedEvents(db, 'Europe/Zagreb')).events[0]?.exdates).toEqual([
      second,
      third,
    ]);

    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb', [third]);
    expect((await exceptions()).map((row) => row.recurrence_id)).toEqual([
      '2026-09-25T09:00:00.000Z',
    ]);
  });

  it('hides an occurrence the server cancelled, in either spelling of the instant', async () => {
    // An ICS EXDATE imported server-side arrives as a replicated row, not through this client.
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb');
    await db.execute(
      'INSERT INTO event_exception (id, event_id, recurrence_id, cancelled) VALUES (?,?,?,1)',
      ['x1', 'e1', '2026-09-18 09:00:00+00'],
    );

    expect((await readSyncedEvents(db, 'Europe/Zagreb')).events[0]?.exdates).toEqual([second]);
  });

  it('hides a cancelled day of an all-day series authored in another zone (ADR-008)', async () => {
    // The series' dates are read in its own zone, so its cancellations have to be too, or the
    // cancelled day would no longer match any occurrence and come back.
    await seedCalendar('c1', '#3B82F6');
    await seedEvent({
      id: 'e1',
      calendar_id: 'c1',
      title: 'Bins out',
      start_utc: '2026-09-10T12:00:00Z',
      end_utc: '2026-09-11T12:00:00Z',
      tz: 'Pacific/Auckland',
      all_day: 1,
      rrule: 'FREQ=WEEKLY',
    });
    await db.execute(
      'INSERT INTO event_exception (id, event_id, recurrence_id, cancelled) VALUES (?,?,?,1)',
      ['x1', 'e1', '2026-09-17T12:00:00Z'],
    );

    const [event] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;

    expect(event?.startMs).toBe(Date.UTC(2026, 8, 10, 22, 0));
    expect(event?.exdates).toEqual([Date.UTC(2026, 8, 17, 22, 0)]);
  });

  it('reads an occurrence changed on the server onto its series, not as a cancellation', async () => {
    // ADR-008 decision 3: a row with a payload is the occurrence as changed, drawn in its place.
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb');
    await db.execute(
      'INSERT INTO event_exception (id, event_id, recurrence_id, override_payload, cancelled) VALUES (?,?,?,?,0)',
      ['x1', 'e1', '2026-09-18T09:00:00Z', '{"title":"Moved"}'],
    );

    const [read] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;
    expect(read?.exdates).toBeUndefined();
    expect(read?.overrides).toEqual([{ at: second, patch: { title: 'Moved' } }]);
  });

  it('writes each changed occurrence as a payload row, and reads it back onto the series', async () => {
    await seedCalendar('c1', '#3B82F6');
    const patch = { title: 'Moved', startMs: second + 3_600_000, endMs: second + 4_500_000 };

    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb', undefined, [{ at: second, patch }]);

    const rows = await db.getAll<{
      recurrence_id: string;
      cancelled: number;
      override_payload: string;
    }>('SELECT recurrence_id, cancelled, override_payload FROM event_exception');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.recurrence_id).toBe('2026-09-18T09:00:00.000Z');
    expect(rows[0]?.cancelled).toBe(0);
    // Wire spelling, `openapi.yaml`'s `EventOverride`.
    expect(JSON.parse(rows[0]!.override_payload)).toEqual({
      title: 'Moved',
      start_utc: '2026-09-18T10:00:00.000Z',
      end_utc: '2026-09-18T10:15:00.000Z',
    });
    expect((await readSyncedEvents(db, 'Europe/Zagreb')).events[0]?.overrides).toEqual([
      { at: second, patch },
    ]);
  });

  it('replaces the set of changes when given one, and leaves it alone when not', async () => {
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb', undefined, [
      { at: second, patch: { title: 'Second' } },
      { at: third, patch: { title: 'Third' } },
    ]);

    // An ordinary edit must not undo a change that replicated in while the sheet was open.
    await saveSyncedEvent(db, { ...series(), title: 'Renamed' }, 'c1', 'Europe/Zagreb');
    expect((await exceptions()).map((row) => row.recurrence_id)).toEqual([
      '2026-09-18T09:00:00.000Z',
      '2026-09-25T09:00:00.000Z',
    ]);

    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb', undefined, [
      { at: third, patch: { notes: 'agenda' } },
    ]);
    const rows = await db.getAll<{ recurrence_id: string; override_payload: string }>(
      'SELECT recurrence_id, override_payload FROM event_exception',
    );
    expect(rows).toEqual([
      { recurrence_id: '2026-09-25T09:00:00.000Z', override_payload: '{"notes":"agenda"}' },
    ]);
  });

  it('keeps what the server put in a payload that this client does not draw', async () => {
    // `url` and `busy_status` belong to a provider; rewriting the change must not blank them.
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb');
    await db.execute(
      'INSERT INTO event_exception (id, event_id, recurrence_id, override_payload, cancelled) VALUES (?,?,?,?,0)',
      [
        'x1',
        'e1',
        '2026-09-18T09:00:00Z',
        '{"title":"Old","url":"https://a.test","busy_status":"free"}',
      ],
    );

    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb', undefined, [
      { at: second, patch: { title: 'New' } },
    ]);

    const row = await db.get<{ id: string; override_payload: string }>(
      'SELECT id, override_payload FROM event_exception',
    );
    expect(row.id).toBe('x1');
    expect(JSON.parse(row.override_payload)).toEqual({
      title: 'New',
      url: 'https://a.test',
      busy_status: 'free',
    });
  });

  it('cancels an occurrence that already has a row by setting it, not by adding a second', async () => {
    // `0001_init.sql` makes (event_id, recurrence_id) unique; a second row would be refused
    // upstream and discarded, and the cancellation lost with it. The row's override goes too:
    // `0005` refuses a row that is cancelled and carries a payload (ADR-008 decision 3).
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb');
    await db.execute(
      'INSERT INTO event_exception (id, event_id, recurrence_id, override_payload, cancelled) VALUES (?,?,?,?,0)',
      ['x1', 'e1', '2026-09-18T09:00:00Z', '{"title":"Moved"}'],
    );

    await saveSyncedEvent(db, series(), 'c1', 'Europe/Zagreb', [second]);

    const rows = await db.getAll<{
      id: string;
      cancelled: number;
      override_payload: string | null;
    }>('SELECT id, cancelled, override_payload FROM event_exception');
    expect(rows).toEqual([{ id: 'x1', cancelled: 1, override_payload: null }]);
  });
});

describe('which calendar a new event belongs to', () => {
  it('is the replicated one when there is exactly one', async () => {
    await seedCalendar('c1', '#3B82F6');
    await expect(defaultCalendarId(db)).resolves.toBe('c1');
  });

  it('is null on a device with nothing replicated yet, so the caller can say so', async () => {
    await expect(defaultCalendarId(db)).resolves.toBeNull();
  });

  it('is stable when several calendars exist, rather than whichever SQLite returns first', async () => {
    await seedCalendar('c2', '#10B981');
    await seedCalendar('c1', '#3B82F6');
    await expect(defaultCalendarId(db)).resolves.toBe('c1');
  });

  it('is the first calendar Settings lists, which is by name (#236)', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute('UPDATE calendar SET name = ? WHERE id = ?', ['Work', 'c1']);
    await seedCalendar('c2', '#10B981');
    await db.execute('UPDATE calendar SET name = ? WHERE id = ?', ['Admin', 'c2']);

    // `c1` is the lower id and would have won under the old `ORDER BY id`; `Admin` is what the
    // reader sees at the top of the list.
    await expect(defaultCalendarId(db)).resolves.toBe('c2');
  });

  it('is the account’s own calendar when it is there, whatever sorts first by name (#295)', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute('UPDATE calendar SET name = ? WHERE id = ?', ['Personal', 'c1']);
    await seedCalendar('c2', '#10B981');
    // Outlook's own calendar is called `Calendar`, which sorts before `Personal`: connecting
    // Outlook sent every new event there.
    await db.execute('UPDATE calendar SET name = ? WHERE id = ?', ['Calendar', 'c2']);

    await expect(defaultCalendarId(db, 'c1')).resolves.toBe('c1');
  });

  it('skips a calendar the provider will not let us write to (#236)', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute('UPDATE calendar SET name = ?, writable = 0 WHERE id = ?', ['Admin', 'c1']);
    await seedCalendar('c2', '#10B981');
    await db.execute('UPDATE calendar SET name = ? WHERE id = ?', ['Work', 'c2']);

    await expect(defaultCalendarId(db)).resolves.toBe('c2');
  });

  it('takes a calendar whose writability has not replicated yet, rather than refusing it', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute('UPDATE calendar SET writable = NULL WHERE id = ?', ['c1']);

    await expect(defaultCalendarId(db)).resolves.toBe('c1');
  });
});

/** Making a calendar of this device's own (#236, FR-2). */
describe('creating a calendar', () => {
  it('writes it as a local calendar the board can draw at once', async () => {
    await createSyncedCalendar(db, {
      id: 'new-1',
      ownerId: 'user-1',
      name: 'Reading group',
      colour: '#C026D3',
    });

    await expect(readCalendars(db)).resolves.toEqual([
      { id: 'new-1', name: 'Reading group', colour: '#C026D3', visible: true, writable: true },
    ]);
  });

  it('marks it `local`, so nothing mistakes it for a mirrored calendar', async () => {
    await createSyncedCalendar(db, {
      id: 'new-1',
      ownerId: 'user-1',
      name: 'Reading group',
      colour: '#C026D3',
    });

    const row = await db.get<{ source: string; owner_id: string }>(
      'SELECT source, owner_id FROM calendar WHERE id = ?',
      ['new-1'],
    );
    // `owner_id` is what `0002_rls_policies.sql`'s `calendar_all_own` checks on the way up.
    expect(row).toEqual({ source: 'local', owner_id: 'user-1' });
  });

  it('can be the calendar a new event then goes to', async () => {
    await createSyncedCalendar(db, {
      id: 'new-1',
      ownerId: 'user-1',
      name: 'Admin',
      colour: '#C026D3',
    });

    await expect(defaultCalendarId(db)).resolves.toBe('new-1');
  });

  it('makes it an overlay when asked, and writes the column only then (#655)', async () => {
    await db.execute('DELETE FROM ps_crud');
    await createSyncedCalendar(db, {
      id: 'plain',
      ownerId: 'user-1',
      name: 'Admin',
      colour: '#C026D3',
    });
    await createSyncedCalendar(db, {
      id: 'timetable',
      ownerId: 'user-1',
      name: 'Timetable',
      colour: '#0D9488',
      overlay: true,
    });

    const calendars = await readCalendars(db);
    expect(calendars.find((it) => it.id === 'timetable')?.overlay).toBe(true);
    expect(calendars.find((it) => it.id === 'plain')?.overlay).toBeUndefined();
    // An ordinary calendar's insert is the one it was before `0026`: the server's default holds.
    const crud = (await db.getCrudBatch(10))?.crud ?? [];
    expect(crud.find((it) => it.id === 'plain')?.opData).not.toHaveProperty('overlay');
    expect(crud.find((it) => it.id === 'timetable')?.opData).toMatchObject({ overlay: 1 });
  });
});

/** Per-calendar colour and visibility (FR-13), on the columns `0001_init.sql` already has. */
describe('the calendars on this device', () => {
  it('reads each replicated calendar, by name', async () => {
    await seedCalendar('c2', '#10B981');
    await db.execute('UPDATE calendar SET name = ?, visible = 0 WHERE id = ?', ['Work', 'c2']);
    await seedCalendar('c1', '#3B82F6');

    await expect(readCalendars(db)).resolves.toEqual([
      { id: 'c1', name: 'Personal', colour: '#3B82F6', visible: true, writable: true },
      { id: 'c2', name: 'Work', colour: '#10B981', visible: false, writable: true },
    ]);
  });

  it('says which connected account a mirrored calendar comes from (#165)', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute('UPDATE calendar SET account_connection_id = ? WHERE id = ?', ['a1', 'c1']);
    await seedCalendar('c2', '#10B981');

    const calendars = await readCalendars(db);
    expect(calendars.find((it) => it.id === 'c1')?.connectionId).toBe('a1');
    expect(calendars.find((it) => it.id === 'c2')?.connectionId).toBeUndefined();
  });

  it('says when a subscribed feed’s last refresh failed, and not what the server said (#160)', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute('UPDATE calendar SET feed_error = ? WHERE id = ?', ['HTTP 404', 'c1']);
    await seedCalendar('c2', '#10B981');

    const calendars = await readCalendars(db);
    expect(calendars.find((it) => it.id === 'c1')?.feedFailed).toBe(true);
    expect(calendars.find((it) => it.id === 'c2')?.feedFailed).toBeUndefined();
  });

  it('reads a subscribed feed as an overlay, and nothing else as one (#470)', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute("UPDATE calendar SET source = 'ics' WHERE id = ?", ['c1']);
    await seedCalendar('c2', '#10B981');
    await db.execute("UPDATE calendar SET source = 'google' WHERE id = ?", ['c2']);
    await seedCalendar('c3', '#DB2777');

    const calendars = await readCalendars(db);
    expect(calendars.find((it) => it.id === 'c1')?.overlay).toBe(true);
    expect(calendars.find((it) => it.id === 'c2')?.overlay).toBeUndefined();
    expect(calendars.find((it) => it.id === 'c3')?.overlay).toBeUndefined();
  });

  it('reads the overlay column once it has replicated, over the source (#655)', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute("UPDATE calendar SET source = 'ics', overlay = 0 WHERE id = ?", ['c1']);
    await seedCalendar('c2', '#10B981');
    await db.execute("UPDATE calendar SET source = 'google', overlay = 1 WHERE id = ?", ['c2']);

    const calendars = await readCalendars(db);
    expect(calendars.find((it) => it.id === 'c1')?.overlay).toBeUndefined();
    expect(calendars.find((it) => it.id === 'c2')?.overlay).toBe(true);
  });

  it('switches a calendar to an overlay and back, queued for the account (#655)', async () => {
    await seedCalendar('c1', '#3B82F6');
    await db.execute('DELETE FROM ps_crud');

    await updateSyncedCalendar(db, 'c1', { overlay: true });
    expect((await readCalendars(db))[0]?.overlay).toBe(true);
    const transaction = await db.getNextCrudTransaction();
    expect(transaction?.crud[0]).toMatchObject({ op: 'PATCH', id: 'c1', opData: { overlay: 1 } });

    await updateSyncedCalendar(db, 'c1', { overlay: false });
    expect((await readCalendars(db))[0]?.overlay).toBeUndefined();
  });

  it('draws every event in the colour its calendar is changed to', async () => {
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, draft(), 'c1', 'Europe/Zagreb');

    await updateSyncedCalendar(db, 'c1', { colour: '#10B981' });

    expect((await readSyncedEvents(db, 'Europe/Zagreb')).events[0]?.colour).toBe('#10B981');
  });

  it('renames a calendar, and changes nothing else about it (#385)', async () => {
    await seedCalendar('c1', '#3B82F6');

    await updateSyncedCalendar(db, 'c1', { name: 'Reading group' });

    const [calendar] = await readCalendars(db);
    expect(calendar?.name).toBe('Reading group');
    expect(calendar?.colour).toBe('#3B82F6');
    expect(calendar?.visible).toBe(true);
  });

  it('still reads a hidden calendar’s events, because their reminders still fire', async () => {
    // Hiding changes what the board draws, not what the person is told (the owner's call,
    // 2026-09-16). The views leave these out; the store and the reminder planner do not.
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, draft(), 'c1', 'Europe/Zagreb');

    await updateSyncedCalendar(db, 'c1', { visible: false });

    expect((await readCalendars(db))[0]?.visible).toBe(false);
    expect(
      (await readSyncedEvents(db, 'Europe/Zagreb')).events.map((event) => event.calendarId),
    ).toEqual(['c1']);
  });

  it('queues the change for the account, carrying the column it changed', async () => {
    await seedCalendar('c1', '#3B82F6');
    // Seeding went through the same queue; a replicated row would not have.
    await db.execute('DELETE FROM ps_crud');

    await updateSyncedCalendar(db, 'c1', { visible: false });

    const transaction = await db.getNextCrudTransaction();
    expect(transaction?.crud).toHaveLength(1);
    expect(transaction?.crud[0]).toMatchObject({
      op: 'PATCH',
      table: 'calendar',
      id: 'c1',
      opData: { visible: 0 },
    });
  });

  it('leaves the other column alone when it changes one', async () => {
    await seedCalendar('c1', '#10B981');

    await updateSyncedCalendar(db, 'c1', { visible: false });
    await updateSyncedCalendar(db, 'c1', { colour: '#F59E0B' });

    await expect(readCalendars(db)).resolves.toEqual([
      { id: 'c1', name: 'Personal', colour: '#F59E0B', visible: false, writable: true },
    ]);
  });
});

/** Deleting a calendar of this account's own (#239, FR-2): it takes its events with it. */
describe('deleting a calendar', () => {
  it('removes the calendar and every event in it, and nothing else', async () => {
    await createSyncedCalendar(db, {
      id: 'mine',
      ownerId: 'user-1',
      name: 'Test',
      colour: '#C026D3',
    });
    await seedCalendar('other', '#3B82F6');
    await saveSyncedEvent(db, draft({ id: 'e1' }), 'mine', 'Europe/Zagreb');
    await saveSyncedEvent(db, draft({ id: 'e2' }), 'mine', 'Europe/Zagreb');
    await saveSyncedEvent(db, draft({ id: 'e3' }), 'other', 'Europe/Zagreb');

    await deleteSyncedCalendar(db, 'mine');

    expect((await readCalendars(db)).map((it) => it.id)).toEqual(['other']);
    expect((await readSyncedEvents(db, 'Europe/Zagreb')).events.map((event) => event.id)).toEqual([
      'e3',
    ]);
  });

  it('queues the events before the calendar, in one transaction, so the account agrees', async () => {
    await createSyncedCalendar(db, {
      id: 'mine',
      ownerId: 'user-1',
      name: 'Test',
      colour: '#C026D3',
    });
    await saveSyncedEvent(db, draft({ id: 'e1' }), 'mine', 'Europe/Zagreb');
    // Drain what the setup queued, so only the deletion is left to read.
    for (
      let next = await db.getNextCrudTransaction();
      next;
      next = await db.getNextCrudTransaction()
    ) {
      await next.complete();
    }

    await deleteSyncedCalendar(db, 'mine');

    const queued = await db.getNextCrudTransaction();
    expect(queued?.crud.map((op) => [op.op, op.table, op.id])).toEqual([
      ['DELETE', 'event', 'e1'],
      ['DELETE', 'calendar', 'mine'],
    ]);
  });

  it('will not delete a mirrored calendar, which leaves with its account instead', async () => {
    await seedCalendar('google', '#3B82F6');
    await db.execute('UPDATE calendar SET account_connection_id = ? WHERE id = ?', [
      'a1',
      'google',
    ]);
    await saveSyncedEvent(db, draft({ id: 'e1' }), 'google', 'Europe/Zagreb');

    await deleteSyncedCalendar(db, 'google');

    expect((await readCalendars(db)).map((it) => it.id)).toEqual(['google']);
    expect((await readSyncedEvents(db, 'Europe/Zagreb')).events).toHaveLength(1);
  });
});

describe('who an event invites (FR-8, #308)', () => {
  /** A replicated `participant` row, as #281's pull writes one from Google's attendees. */
  async function seedParticipant(
    id: string,
    email: string,
    role: string,
    rsvp: string,
  ): Promise<void> {
    await db.execute(
      'INSERT INTO participant (id, event_id, email, role, rsvp_status) VALUES (?,?,?,?,?)',
      [id, 'e1', email, role, rsvp],
    );
  }

  async function participants() {
    return db.getAll<{ id: string; email: string; role: string; rsvp_status: string | null }>(
      'SELECT id, email, role, rsvp_status FROM participant ORDER BY email',
    );
  }

  it('reads the invitees and their replies onto the event, and the organiser apart from them', async () => {
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, draft(), 'c1', 'Europe/Zagreb');
    await seedParticipant('p1', 'me@example.com', 'organiser', 'accepted');
    await seedParticipant('p2', 'ana@example.com', 'required', 'accepted');
    await seedParticipant('p3', 'ben@example.com', 'optional', 'needs_action');

    const [event] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;

    expect(event?.organiser).toBe('me@example.com');
    expect(event?.invitees).toEqual([
      { email: 'ana@example.com', rsvp: 'accepted' },
      { email: 'ben@example.com', rsvp: 'needs_action' },
    ]);
  });

  it('reads an event nobody is invited to with no invitees and no organiser', async () => {
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, draft(), 'c1', 'Europe/Zagreb');

    const [event] = (await readSyncedEvents(db, 'Europe/Zagreb')).events;

    expect(event?.invitees).toBeUndefined();
    expect(event?.organiser).toBeUndefined();
  });

  it('adds a new invitee as a required row awaiting a reply', async () => {
    await seedCalendar('c1', '#3B82F6');

    await saveSyncedEvent(
      db,
      draft({ invitees: [{ email: 'ana@example.com', rsvp: 'needs_action' }] }),
      'c1',
      'Europe/Zagreb',
    );

    expect(await participants()).toEqual([
      expect.objectContaining({
        email: 'ana@example.com',
        role: 'required',
        rsvp_status: 'needs_action',
      }),
    ]);
  });

  it('removes who was taken off, and leaves the rest and the organiser exactly as they were', async () => {
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, draft(), 'c1', 'Europe/Zagreb');
    await seedParticipant('p1', 'me@example.com', 'organiser', 'accepted');
    await seedParticipant('p2', 'ana@example.com', 'optional', 'accepted');
    await seedParticipant('p3', 'ben@example.com', 'required', 'declined');

    // The reply the editor holds is stale on purpose: the row's is the provider's, and wins.
    await saveSyncedEvent(
      db,
      draft({ invitees: [{ email: 'ana@example.com', rsvp: 'needs_action' }] }),
      'c1',
      'Europe/Zagreb',
    );

    expect(await participants()).toEqual([
      { id: 'p2', email: 'ana@example.com', role: 'optional', rsvp_status: 'accepted' },
      { id: 'p1', email: 'me@example.com', role: 'organiser', rsvp_status: 'accepted' },
    ]);
  });

  it('matches an invitee to their row ignoring case, rather than inviting them twice', async () => {
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, draft(), 'c1', 'Europe/Zagreb');
    await seedParticipant('p2', 'Ana@Example.com', 'required', 'accepted');

    await saveSyncedEvent(
      db,
      draft({ invitees: [{ email: 'ana@example.com', rsvp: 'accepted' }] }),
      'c1',
      'Europe/Zagreb',
    );

    expect((await participants()).map((it) => it.id)).toEqual(['p2']);
  });

  it('leaves the rows alone on a save that does not carry invitees', async () => {
    await seedCalendar('c1', '#3B82F6');
    await saveSyncedEvent(db, draft(), 'c1', 'Europe/Zagreb');
    await seedParticipant('p2', 'ana@example.com', 'required', 'accepted');

    await saveSyncedEvent(db, draft({ title: 'Renamed' }), 'c1', 'Europe/Zagreb');

    expect((await participants()).map((it) => it.id)).toEqual(['p2']);
  });
});
