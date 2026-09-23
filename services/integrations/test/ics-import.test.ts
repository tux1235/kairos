import { describe, expect, it } from 'vitest';
import { icsToEvents } from '../src/ics-import.js';
import { calendarToIcs, eventToVevent } from '../src/ics-export.js';
import type { StoredEvent } from '@kairos/db';

const NOW = new Date('2026-09-10T12:00:00.000Z');
const CAL = 'cal-1';
const TZ = 'Europe/Zagreb';

function vcalendar(vevents: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN', ...vevents, 'END:VCALENDAR'].join(
    '\r\n',
  );
}

function storedEvent(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: '00000000-0000-4000-8000-000000000201',
    calendar_id: CAL,
    title: 'Coffee with Ana',
    start_utc: '2026-09-10T13:00:00.000Z',
    end_utc: '2026-09-10T13:45:00.000Z',
    tz: TZ,
    all_day: false,
    rrule: null,
    location: null,
    notes: null,
    url: null,
    busy_status: 'busy',
    alerts: [],
    alarm: false,
    colour: null,
    tags: [],
    ...overrides,
  };
}

describe('icsToEvents', () => {
  it('reads a zoned timed event back to the same UTC instant and zone', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e1@kairos.app',
        'DTSTART;TZID=Europe/Zagreb:20260910T150000',
        'DTEND;TZID=Europe/Zagreb:20260910T154500',
        'DTSTAMP:20260910T120000Z',
        'SUMMARY:Coffee with Ana',
        'END:VEVENT',
      ].join('\r\n'),
    ]);

    const { events, skipped } = icsToEvents(ics, CAL, TZ);
    expect(skipped).toEqual([]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      calendar_id: CAL,
      title: 'Coffee with Ana',
      start_utc: '2026-09-10T13:00:00.000Z',
      end_utc: '2026-09-10T13:45:00.000Z',
      tz: TZ,
      all_day: false,
      busy_status: 'busy',
    });
  });

  it('reads a bare UTC (Z-suffixed) instant with tz "UTC"', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e2@kairos.app',
        'DTSTART:20260910T130000Z',
        'DTEND:20260910T134500Z',
        'SUMMARY:Standup',
        'END:VEVENT',
      ].join('\r\n'),
    ]);

    const { events } = icsToEvents(ics, CAL, TZ);
    expect(events[0]).toMatchObject({
      start_utc: '2026-09-10T13:00:00.000Z',
      end_utc: '2026-09-10T13:45:00.000Z',
      tz: 'UTC',
    });
  });

  it('resolves a floating local time (no TZID, no Z) against defaultTz', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e3@kairos.app',
        'DTSTART:20260910T150000',
        'DTEND:20260910T154500',
        'SUMMARY:Floating',
        'END:VEVENT',
      ].join('\r\n'),
    ]);

    const { events } = icsToEvents(ics, CAL, TZ);
    expect(events[0]).toMatchObject({ start_utc: '2026-09-10T13:00:00.000Z', tz: TZ });
  });

  it("reads an all-day VALUE=DATE event in the caller's default zone", () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e4@kairos.app',
        'DTSTART;VALUE=DATE:20261101',
        'DTEND;VALUE=DATE:20261102',
        'SUMMARY:All day',
        'END:VEVENT',
      ].join('\r\n'),
    ]);

    const { events } = icsToEvents(ics, CAL, TZ);
    expect(events[0]).toMatchObject({
      all_day: true,
      start_utc: '2026-10-31T23:00:00.000Z',
      end_utc: '2026-11-01T23:00:00.000Z',
      tz: TZ,
    });
  });

  it('unescapes text fields and reads LOCATION/DESCRIPTION/URL', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e5@kairos.app',
        'DTSTART:20260910T130000Z',
        'DTEND:20260910T134500Z',
        'SUMMARY:Standup\\; sync\\, notes\\nsecond line',
        'LOCATION:Kaffeine',
        'DESCRIPTION:Bring the laptop',
        'URL:https://kairos.app/e/1',
        'END:VEVENT',
      ].join('\r\n'),
    ]);

    const { events } = icsToEvents(ics, CAL, TZ);
    expect(events[0]).toMatchObject({
      title: 'Standup; sync, notes\nsecond line',
      location: 'Kaffeine',
      notes: 'Bring the laptop',
      url: 'https://kairos.app/e/1',
    });
  });

  it('unfolds a continuation line before parsing', () => {
    const longTitle = 'A'.repeat(120);
    const ics = vcalendar([eventToVevent(storedEvent({ title: longTitle }), NOW)]);
    const { events, skipped } = icsToEvents(ics, CAL, TZ);
    expect(skipped).toEqual([]);
    expect(events[0]!.title).toBe(longTitle);
  });

  it.each([
    ['TRANSP:TRANSPARENT', 'STATUS:CONFIRMED', 'free'],
    ['TRANSP:OPAQUE', 'STATUS:TENTATIVE', 'tentative'],
    ['TRANSP:OPAQUE', 'STATUS:CONFIRMED', 'busy'],
  ] as const)('maps %s / %s to busy_status %s', (transp, status, busyStatus) => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e6@kairos.app',
        'DTSTART:20260910T130000Z',
        'DTEND:20260910T134500Z',
        'SUMMARY:Status test',
        transp,
        status,
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    expect(icsToEvents(ics, CAL, TZ).events[0]!.busy_status).toBe(busyStatus);
  });

  it('reads VALARMs back into alerts, DISPLAY mapping to no alarm', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e8@kairos.app',
        'DTSTART:20260910T130000Z',
        'DTEND:20260910T134500Z',
        'SUMMARY:Reminded',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:-PT15M',
        'DESCRIPTION:Reminded',
        'END:VALARM',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:PT0M',
        'DESCRIPTION:Reminded',
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    const event = icsToEvents(ics, CAL, TZ).events[0]!;
    expect(event.alerts).toEqual([15, 0]);
    expect(event.alarm).toBe(false);
  });

  it('reads an ACTION:AUDIO VALARM as the alarm flag', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e9@kairos.app',
        'DTSTART:20260910T130000Z',
        'DTEND:20260910T134500Z',
        'SUMMARY:Alarmed',
        'BEGIN:VALARM',
        'ACTION:AUDIO',
        'TRIGGER:-PT10M',
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    const event = icsToEvents(ics, CAL, TZ).events[0]!;
    expect(event.alerts).toEqual([10]);
    expect(event.alarm).toBe(true);
  });

  it('ignores a VALARM with an absolute (VALUE=DATE-TIME) trigger rather than failing the event', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e10@kairos.app',
        'DTSTART:20260910T130000Z',
        'DTEND:20260910T134500Z',
        'SUMMARY:Absolute trigger',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER;VALUE=DATE-TIME:20260910T120000Z',
        'DESCRIPTION:x',
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    const { events, skipped } = icsToEvents(ics, CAL, TZ);
    expect(skipped).toEqual([]);
    expect(events[0]!.alerts).toEqual([]);
  });

  it("a VALARM's own DESCRIPTION is never mistaken for the event's (nesting is respected)", () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e11@kairos.app',
        'DTSTART:20260910T130000Z',
        'DTEND:20260910T134500Z',
        'SUMMARY:No notes of its own',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:-PT5M',
        'DESCRIPTION:This belongs to the alarm, not the event',
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    expect(icsToEvents(ics, CAL, TZ).events[0]!.notes).toBeNull();
  });

  it('round-trips alerts and the alarm flag through export and back', () => {
    const ics = vcalendar([
      eventToVevent(storedEvent({ id: 'e12', alerts: [30, 0, -15], alarm: true }), NOW),
    ]);
    const event = icsToEvents(ics, CAL, TZ).events[0]!;
    expect(event.alerts).toEqual([30, 0, -15]);
    expect(event.alarm).toBe(true);
  });

  it('passes a valid RRULE through verbatim', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:e7@kairos.app',
        'DTSTART;TZID=Europe/Zagreb:20260910T150000',
        'DTEND;TZID=Europe/Zagreb:20260910T154500',
        'SUMMARY:Weekly',
        'RRULE:FREQ=WEEKLY;BYDAY=MO',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    expect(icsToEvents(ics, CAL, TZ).events[0]!.rrule).toBe('FREQ=WEEKLY;BYDAY=MO');
  });

  it('skips (does not throw on) a VEVENT with a malformed RRULE, and reports why', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:bad-rrule@kairos.app',
        'DTSTART;TZID=Europe/Zagreb:20260910T150000',
        'DTEND;TZID=Europe/Zagreb:20260910T154500',
        'SUMMARY:Broken',
        'RRULE:NOT-A-RULE',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    const { events, skipped } = icsToEvents(ics, CAL, TZ);
    expect(events).toEqual([]);
    expect(skipped).toEqual([{ uid: 'bad-rrule@kairos.app', reason: expect.any(String) }]);
  });

  it('skips a VEVENT missing DTEND, and one where end is not after start', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:no-end@kairos.app',
        'DTSTART:20260910T130000Z',
        'SUMMARY:No end',
        'END:VEVENT',
      ].join('\r\n'),
      [
        'BEGIN:VEVENT',
        'UID:backwards@kairos.app',
        'DTSTART:20260910T140000Z',
        'DTEND:20260910T130000Z',
        'SUMMARY:Backwards',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    const { events, skipped } = icsToEvents(ics, CAL, TZ);
    expect(events).toEqual([]);
    expect(skipped.map((s) => s.uid)).toEqual(['no-end@kairos.app', 'backwards@kairos.app']);
  });

  it('skips a VEVENT using DURATION instead of DTEND rather than guessing', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:duration@kairos.app',
        'DTSTART:20260910T130000Z',
        'DURATION:PT45M',
        'SUMMARY:Duration-based',
        'END:VEVENT',
      ].join('\r\n'),
    ]);
    const { events, skipped } = icsToEvents(ics, CAL, TZ);
    expect(events).toEqual([]);
    expect(skipped[0]).toMatchObject({ uid: 'duration@kairos.app' });
  });

  it('continues past a skipped VEVENT and imports the rest of the calendar', () => {
    const ics = vcalendar([
      [
        'BEGIN:VEVENT',
        'UID:bad@kairos.app',
        'DTSTART:20260910T130000Z',
        'SUMMARY:Bad',
        'END:VEVENT',
      ].join('\r\n'),
      eventToVevent(storedEvent({ id: 'good' }), NOW),
    ]);
    const { events, skipped } = icsToEvents(ics, CAL, TZ);
    expect(skipped).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(events[0]!.title).toBe('Coffee with Ana');
  });

  it('imports nothing from a calendar with no VEVENTs', () => {
    expect(icsToEvents(vcalendar([]), CAL, TZ)).toEqual({ events: [], skipped: [] });
  });

  it('round-trips a whole calendar through calendarToIcs and back', () => {
    const originals = [
      storedEvent({ id: 'a' }),
      storedEvent({
        id: 'b',
        all_day: true,
        start_utc: '2026-10-31T23:00:00.000Z',
        end_utc: '2026-11-01T23:00:00.000Z',
        title: 'Conference',
        location: 'Zagreb',
      }),
    ];
    const ics = calendarToIcs('Personal', originals, NOW);
    const { events, skipped } = icsToEvents(ics, CAL, TZ);
    expect(skipped).toEqual([]);
    expect(events).toHaveLength(2);
    // ADR-009: ics-export.ts still derives a UID from event.id (`${id}@kairos.app`) rather than
    // writing a stored one, and ics-import.ts now keeps it instead of discarding it (decision 2)
    // — so the re-imported event carries a uid the pre-export original never had.
    expect(events.map((e) => ({ ...e, calendar_id: undefined, uid: undefined }))).toEqual(
      originals.map(({ id: _id, ...rest }) => ({
        ...rest,
        calendar_id: undefined,
        uid: undefined,
      })),
    );
    expect(events.map((e) => e.uid)).toEqual(originals.map((o) => `${o.id}@kairos.app`));
  });
});
