/**
 * Crossing between a replicated row and a drawable event (ADR-002, SSD §6.4).
 *
 * `src/sync/mapping.ts` is pure on purpose: the awkward cases here are the ones that otherwise
 * only show up on a device in a zone nobody tested in. The timestamp cases are the point of the
 * file — a calendar that reads an absolute instant as a local one is wrong by an offset
 * everywhere except the machine it was written on.
 */
import { describe, expect, it } from 'vitest';
import {
  formatInstant,
  parseAlerts,
  parseInstant,
  parseTags,
  toEventWrite,
  toOverride,
  toOverridePayload,
  toStoredEvent,
} from '../src/sync/mapping';
import type { EventRow } from '../src/sync/mapping';
import type { StoredEvent } from '../src/calendar-store';

/** The zone the board is read in — the account's `home_tz`. */
const HOME = 'Europe/Zagreb';

/** 09:00 UTC on Friday 11 September 2026. */
const INSTANT = Date.UTC(2026, 8, 11, 9, 0, 0);

function row(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 'e1',
    calendar_id: 'c1',
    title: 'Coffee with Ana',
    start_utc: '2026-09-11T09:00:00Z',
    end_utc: '2026-09-11T10:00:00Z',
    tz: 'Europe/Zagreb',
    all_day: 0,
    location: 'Kavana',
    notes: '',
    ...overrides,
  };
}

describe('parseInstant', () => {
  it('reads ISO-8601 with an explicit Z', () => {
    expect(parseInstant('2026-09-11T09:00:00Z')).toBe(INSTANT);
  });

  it("reads Postgres's space separator and two-digit offset", () => {
    expect(parseInstant('2026-09-11 09:00:00+00')).toBe(INSTANT);
  });

  it('reads a full offset', () => {
    expect(parseInstant('2026-09-11 11:00:00+02:00')).toBe(INSTANT);
  });

  it('reads a timestamp with no zone as UTC, never as device-local', () => {
    // The one that matters. Under a local reading this is wrong by the runner's offset in every
    // zone but UTC — silently, and only for people who do not live in UTC.
    expect(parseInstant('2026-09-11T09:00:00')).toBe(INSTANT);
  });

  it('is null for nothing, blank and nonsense', () => {
    expect(parseInstant(null)).toBeNull();
    expect(parseInstant('   ')).toBeNull();
    expect(parseInstant('not a date')).toBeNull();
  });

  it('round-trips an instant through the column format', () => {
    expect(parseInstant(formatInstant(INSTANT))).toBe(INSTANT);
  });
});

describe('parseAlerts', () => {
  it('reads the array this app writes', () => {
    expect(parseAlerts('[-10,-60]')).toEqual([-10, -60]);
  });

  it('is empty for nothing, malformed JSON and a non-array', () => {
    expect(parseAlerts(null)).toEqual([]);
    expect(parseAlerts('[-10,')).toEqual([]);
    expect(parseAlerts('{"a":1}')).toEqual([]);
  });

  it('drops entries that are not finite numbers rather than the whole array', () => {
    // A damaged row costs the reminder it damaged, not the event and not the other reminders.
    expect(parseAlerts('[-10,"soon",null,-60]')).toEqual([-10, -60]);
  });
});

describe('parseTags', () => {
  it('reads the array this app writes', () => {
    expect(parseTags('["Exam","Maths"]')).toEqual(['Exam', 'Maths']);
  });

  it('is empty for nothing, malformed JSON and a non-array', () => {
    expect(parseTags(null)).toEqual([]);
    expect(parseTags('["Exam"')).toEqual([]);
    expect(parseTags('{"a":1}')).toEqual([]);
  });

  it('drops entries that are not strings rather than the whole array', () => {
    expect(parseTags('["Exam",7,null,"Maths"]')).toEqual(['Exam', 'Maths']);
  });

  it('keeps them the way an event keeps them, whatever wrote the row', () => {
    // ADR-010 leaves trimmed, non-empty and unique-ignoring-case to the client and has the server
    // refuse only a null or empty tag — so another client's row can hold spellings this board's
    // own invariant does not allow, and reading is where they are made to hold.
    expect(parseTags('["Exam "," exam","","Maths"]')).toEqual(['Exam', 'Maths']);
  });
});

describe('toStoredEvent', () => {
  it('carries the row, reminders included, onto one event', () => {
    // `alerts` is `integer[]` in Postgres (0005), and PowerSync replicates an array as JSON text.
    const event = toStoredEvent(row({ alerts: '[15]', alarm: 1 }), '#3B82F6', HOME);
    expect(event).toEqual({
      id: 'e1',
      calendarId: 'c1',
      title: 'Coffee with Ana',
      startMs: INSTANT,
      endMs: INSTANT + 3_600_000,
      allDay: false,
      colour: '#3B82F6',
      location: 'Kavana',
      notes: '',
      alerts: [15],
      alarm: true,
      ownColour: null,
      tags: [],
      rrule: null,
    });
  });

  it('carries the recurrence rule as written, and none as null (FR-5)', () => {
    expect(toStoredEvent(row({ rrule: 'FREQ=WEEKLY;BYDAY=MO,WE' }), '#3B82F6', HOME)?.rrule).toBe(
      'FREQ=WEEKLY;BYDAY=MO,WE',
    );
    // `0001` defaults the column to NULL, and an empty string means the same thing.
    expect(toStoredEvent(row({ rrule: '' }), '#3B82F6', HOME)?.rrule).toBeNull();
  });

  it('takes colour from the calendar when the event has not chosen its own', () => {
    // 0001_init.sql puts colour on `calendar` and FR-4 colour-codes per calendar; ADR-010's
    // per-event colour is the exception, and this row has not taken it.
    expect(toStoredEvent(row(), '#10B981', HOME)?.colour).toBe('#10B981');
  });

  it("carries the event's own colour and tags onto it (ADR-010, 0006)", () => {
    // `tags` is `text[]` in Postgres, so it replicates as JSON text the way `alerts` does.
    const event = toStoredEvent(
      row({ colour: '#16A34A', tags: '["Exam","Maths"]' }),
      '#3B82F6',
      HOME,
    );
    expect(event?.ownColour).toBe('#16A34A');
    expect(event?.tags).toEqual(['Exam', 'Maths']);
  });

  it("draws the event's own colour in place of its calendar's (ADR-010)", () => {
    // **`colour` is what the board draws and an own colour replaces the calendar's** — the same
    // `ownColour ?? calendarColour` the editor keeps (`EventEditor.tsx`) and the device's own
    // calendar stores. Read the calendar's here and a coloured event is drawn in its calendar's
    // colour on every device but the one that set it, which is the whole of FR-13's per-event half.
    expect(toStoredEvent(row({ colour: '#16A34A' }), '#3B82F6', HOME)?.colour).toBe('#16A34A');
    // And with no colour of its own, its calendar's, which is what `null` in the column means.
    expect(toStoredEvent(row(), '#3B82F6', HOME)?.colour).toBe('#3B82F6');
  });

  it('has no own colour and no tags on a row that replicated before 0006', () => {
    const event = toStoredEvent(row(), '#3B82F6', HOME);
    expect(event?.ownColour).toBeNull();
    expect(event?.tags).toEqual([]);
  });

  it('has no alerts and no alarm on a row that replicated before 0005', () => {
    // Adding a column rewrites no row, so PowerSync never re-sends one it already had: on this
    // device the columns read as absent until the event next changes upstream.
    const event = toStoredEvent(row(), '#3B82F6', HOME);
    expect(event?.alerts).toEqual([]);
    expect(event?.alarm).toBe(false);
  });

  it('reads all_day as the 0/1 Postgres booleans replicate as', () => {
    expect(toStoredEvent(row({ all_day: 1 }), '#3B82F6', HOME)?.allDay).toBe(true);
  });

  it('defaults the nullable text columns rather than drawing null', () => {
    const event = toStoredEvent(row({ title: null, location: null, notes: null }), '#3B82F6', HOME);
    expect(event).toMatchObject({ title: '', location: '', notes: '' });
  });

  it('is null when the row has no usable start or end', () => {
    // Undrawable rather than drawn at the epoch: the caller counts these, it does not guess.
    expect(toStoredEvent(row({ start_utc: null }), '#3B82F6', HOME)).toBeNull();
    expect(toStoredEvent(row({ end_utc: 'not a date' }), '#3B82F6', HOME)).toBeNull();
  });
});

/**
 * ADR-008 decision 1: an all-day event is midnight to midnight **in its own `tz`**, and its dates
 * are read there, never in the viewer's zone. The board draws every all-day event as midnight to
 * midnight in the home zone, so the crossing keeps the dates and moves the midnights.
 */
describe('an all-day event’s dates', () => {
  /** Friday 11 September 2026, all day, authored in Auckland (NZST, +12). */
  const auckland = (overrides: Partial<EventRow> = {}) =>
    row({
      all_day: 1,
      tz: 'Pacific/Auckland',
      start_utc: '2026-09-10T12:00:00Z',
      end_utc: '2026-09-11T12:00:00Z',
      ...overrides,
    });

  it('are read in the zone the event was authored in, not the home zone', () => {
    // Read in Zagreb, Auckland's midnight is 14:00 on the 10th — a birthday a day early.
    const event = toStoredEvent(auckland(), '#3B82F6', HOME);
    // Midnight to midnight on the 11th in Zagreb (CEST, +2).
    expect(event?.startMs).toBe(Date.UTC(2026, 8, 10, 22, 0));
    expect(event?.endMs).toBe(Date.UTC(2026, 8, 11, 22, 0));
  });

  it('keep a timed event’s instants as they are, whatever its zone', () => {
    // A meeting is at one instant for everybody; only a date floats.
    const event = toStoredEvent(auckland({ all_day: 0 }), '#3B82F6', HOME);
    expect(event?.startMs).toBe(Date.UTC(2026, 8, 10, 12, 0));
  });

  it('keep an all-day event in a zone this client cannot read where it is', () => {
    // Drawn possibly a day off rather than not at all — the trade `parseInstant` makes too.
    const event = toStoredEvent(auckland({ tz: 'Not/AZone' }), '#3B82F6', HOME);
    expect(event?.startMs).toBe(Date.UTC(2026, 8, 10, 12, 0));
  });
});

/**
 * ADR-008 decision 3: an `event_exception` row with an `override_payload` is one occurrence as
 * changed — a partial patch in wire spelling, which the board needs in its own.
 */
describe('toOverride', () => {
  const series = row({ rrule: 'FREQ=WEEKLY' });
  const recurrence = '2026-09-18T09:00:00Z';
  const AT = Date.UTC(2026, 8, 18, 9, 0);

  it('reads each field a payload carries into the board’s spelling, and only those', () => {
    const payload = JSON.stringify({
      title: 'Coffee, moved',
      start_utc: '2026-09-18T11:00:00Z',
      end_utc: '2026-09-18T12:00:00Z',
      location: null,
      notes: 'upstairs',
      alerts: [5],
      alarm: true,
    });

    expect(toOverride(series, recurrence, payload, HOME)).toEqual({
      at: AT,
      patch: {
        title: 'Coffee, moved',
        startMs: Date.UTC(2026, 8, 18, 11, 0),
        endMs: Date.UTC(2026, 8, 18, 12, 0),
        location: '',
        notes: 'upstairs',
        alerts: [5],
        alarm: true,
      },
    });
  });

  it('reads all_day as the board’s allDay', () => {
    const payload = JSON.stringify({ all_day: true });
    expect(toOverride(series, recurrence, payload, HOME)?.patch).toEqual({ allDay: true });
  });

  it('leaves out what the board does not draw, rather than inventing a field for it', () => {
    // `url` and `busy_status` are the server's; this client has nowhere to show them yet.
    const payload = JSON.stringify({ url: 'https://example.com', busy_status: 'free' });
    expect(toOverride(series, recurrence, payload, HOME)).toEqual({ at: AT, patch: {} });
  });

  it('reads an all-day series from another zone in that zone, its occurrence key included', () => {
    const auckland = row({ all_day: 1, tz: 'Pacific/Auckland', rrule: 'FREQ=WEEKLY' });
    // Friday 18 September in Auckland, moved to Saturday the 19th.
    const payload = JSON.stringify({
      start_utc: '2026-09-18T12:00:00Z',
      end_utc: '2026-09-19T12:00:00Z',
    });

    expect(toOverride(auckland, '2026-09-17T12:00:00Z', payload, HOME)).toEqual({
      at: Date.UTC(2026, 8, 17, 22, 0),
      patch: { startMs: Date.UTC(2026, 8, 18, 22, 0), endMs: Date.UTC(2026, 8, 19, 22, 0) },
    });
  });

  it('is null for a payload or an occurrence it cannot read', () => {
    // Drawn as the generated occurrence: the appointment stays, only the change is missing.
    expect(toOverride(series, recurrence, 'not json', HOME)).toBeNull();
    expect(toOverride(series, recurrence, '[1,2]', HOME)).toBeNull();
    expect(toOverride(series, 'not a date', '{"title":"x"}', HOME)).toBeNull();
  });
});

describe('toOverridePayload', () => {
  it('writes a patch in wire spelling, only the fields it holds', () => {
    const payload = toOverridePayload(
      {
        title: 'Moved',
        startMs: INSTANT,
        endMs: INSTANT + 3_600_000,
        allDay: false,
        location: '',
        alerts: [5],
        alarm: true,
      },
      null,
    );

    expect(JSON.parse(payload)).toEqual({
      title: 'Moved',
      start_utc: '2026-09-11T09:00:00.000Z',
      end_utc: '2026-09-11T10:00:00.000Z',
      all_day: false,
      location: '',
      alerts: [5],
      alarm: true,
    });
  });

  it('round-trips through toOverride', () => {
    const patch = { title: 'Moved', startMs: INSTANT, notes: 'upstairs', alerts: [10] };
    const back = toOverride(
      row({ rrule: 'FREQ=WEEKLY' }),
      '2026-09-11T09:00:00Z',
      toOverridePayload(patch, null),
      HOME,
    );
    expect(back?.patch).toEqual(patch);
  });

  it('keeps the fields of the payload it replaces that this client does not write', () => {
    // `tz` is left behind on purpose: the series is written in the home zone with it (`toEventWrite`).
    const previous =
      '{"title":"Old","url":"https://a.test","busy_status":"free","tz":"Asia/Tokyo"}';
    expect(JSON.parse(toOverridePayload({ title: 'New' }, previous))).toEqual({
      title: 'New',
      url: 'https://a.test',
      busy_status: 'free',
    });
  });
});

describe('toEventWrite', () => {
  const event: StoredEvent = {
    id: 'e1',
    title: 'Coffee with Ana',
    startMs: INSTANT,
    endMs: INSTANT + 3_600_000,
    allDay: false,
    colour: '#3B82F6',
    location: 'Kavana',
    notes: 'downstairs',
    alerts: [15, 60],
    alarm: true,
    ownColour: null,
    tags: [],
    rrule: 'FREQ=WEEKLY',
  };

  it('writes the columns 0001_init.sql requires, and only those', () => {
    expect(toEventWrite(event, 'c1', 'Europe/Zagreb')).toEqual({
      id: 'e1',
      calendar_id: 'c1',
      title: 'Coffee with Ana',
      start_utc: '2026-09-11T09:00:00.000Z',
      end_utc: '2026-09-11T10:00:00.000Z',
      tz: 'Europe/Zagreb',
      all_day: 0,
      location: 'Kavana',
      notes: 'downstairs',
      rrule: 'FREQ=WEEKLY',
      // JSON text, the way PowerSync holds an array; `connector.ts` makes it one again on upload.
      alerts: '[15,60]',
      alarm: 1,
      // No colour of its own means the calendar's, which is `null` in the column (ADR-010).
      colour: null,
      tags: '[]',
    });
  });

  it("writes the event's own colour and tags, which belong to the series (ADR-010)", () => {
    const own = toEventWrite(
      { ...event, ownColour: '#16A34A', tags: ['Exam', 'Maths'] },
      'c1',
      'Europe/Zagreb',
    );
    expect(own).toMatchObject({ colour: '#16A34A', tags: '["Exam","Maths"]' });
  });

  it('writes no column it does not own', () => {
    // Blanking a provider's etag would claim this client owns an event it mirrors (SSD §6.6),
    // and busy_status is not the store's to author. `rrule` is, since the Repeat row (#115), and
    // so are the reminders, since 0005 gave them columns (ADR-008).
    // Asserted as the whole key set so a column added here has to be added to this list
    // deliberately.
    expect(Object.keys(toEventWrite(event, 'c1', 'UTC')).sort()).toEqual([
      'alarm',
      'alerts',
      'all_day',
      'calendar_id',
      'colour',
      'end_utc',
      'id',
      'location',
      'notes',
      'rrule',
      'start_utc',
      'tags',
      'title',
      'tz',
    ]);
  });

  it('survives a round trip through both directions', () => {
    const write = toEventWrite(event, 'c1', 'Europe/Zagreb');
    const back = toStoredEvent(write, '#3B82F6', HOME);
    // Plus the calendar it was written into, which the event read back belongs to.
    expect(back).toEqual({ ...event, calendarId: 'c1' });
  });

  it('survives a round trip carrying its own colour and tags (ADR-010)', () => {
    // `colour` matches `ownColour` because that is what an event with its own colour looks like
    // everywhere else — the editor writes both together (`ownColour ?? zeroColour`).
    const own: StoredEvent = {
      ...event,
      ownColour: '#16A34A',
      colour: '#16A34A',
      tags: ['Exam', 'Maths'],
    };
    const write = toEventWrite(own, 'c1', 'Europe/Zagreb');
    expect(toStoredEvent(write, '#3B82F6', HOME)).toEqual({ ...own, calendarId: 'c1' });
  });
});
