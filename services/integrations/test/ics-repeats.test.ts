import { describe, expect, it } from 'vitest';
import { expandRecurrence, instantToZoned, parseRRule } from '@kairos/core';
import type { EventInput } from '@kairos/db';
import { icsToEvents } from '../src/ics-import.js';
import { foldRepeats } from '../src/ics-repeats.js';

const CAL = 'cal-1';
const TZ = 'Europe/Zagreb';
const DAY = 86_400_000;
const HOUR = 3_600_000;

function vcalendar(vevents: string[]): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN', ...vevents, 'END:VCALENDAR'].join(
    '\r\n',
  );
}

/** `20260907T081500`, Zagreb wall-clock, `days` after 7 September 2026 (a Monday). */
function local(days: number, hour: number, minute = 0): string {
  const date = new Date(Date.UTC(2026, 8, 7 + days));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(hour)}${pad(minute)}00`;
}

function vevent(fields: Record<string, string>): string {
  return [
    'BEGIN:VEVENT',
    ...Object.entries(fields).map(([k, v]) => `${k}:${v}`),
    'END:VEVENT',
  ].join('\r\n');
}

/** A lecture in Zagreb's zone, `week` weeks after the first Monday, `offset` days into the week. */
function lecture(week: number, overrides: Record<string, string> = {}, offset = 0): string {
  const days = week * 7 + offset;
  return vevent({
    UID: `lecture-${offset}-${week}@faculty`,
    SUMMARY: 'Linear algebra',
    LOCATION: 'Hall B4',
    [`DTSTART;TZID=${TZ}`]: local(days, 8, 15),
    [`DTEND;TZID=${TZ}`]: local(days, 10),
    ...overrides,
  });
}

function fold(vevents: string[]): EventInput[] {
  const { events, exceptions } = icsToEvents(vcalendar(vevents), CAL, TZ);
  return foldRepeats(events, exceptions, TZ);
}

/** Every instant a folded event stands for, as its RRULE expands it. */
function instants(event: EventInput): number[] {
  const start = Date.parse(event.start_utc);
  if (event.rrule === null) return [start];
  return expandRecurrence(instantToZoned(start, event.tz), event.tz, parseRRule(event.rrule));
}

function original(vevents: string[]): number[] {
  return icsToEvents(vcalendar(vevents), CAL, TZ)
    .events.map((event) => Date.parse(event.start_utc))
    .sort((a, b) => a - b);
}

describe('foldRepeats: a weekly run', () => {
  const weeks = Array.from({ length: 15 }, (_, week) => lecture(week));

  it('becomes one series, with the first one’s UID and a COUNT', () => {
    const [series, ...rest] = fold(weeks);

    expect(rest).toEqual([]);
    expect(series).toMatchObject({
      title: 'Linear algebra',
      location: 'Hall B4',
      uid: 'lecture-0-0@faculty',
      rrule: 'FREQ=WEEKLY;COUNT=15',
      tz: TZ,
    });
  });

  it('stands for exactly the instants it replaced, across the end of summer time', () => {
    // 7 September to 14 December 2026 crosses 25 October, when Zagreb moves back an hour.
    const [series] = fold(weeks);

    expect(instants(series!)).toEqual(original(weeks));
  });

  it('keeps every event’s length', () => {
    const [series] = fold(weeks);

    expect(Date.parse(series!.end_utc) - Date.parse(series!.start_utc)).toBe(1.75 * HOUR);
  });
});

describe('foldRepeats: times written in UTC', () => {
  // The same 08:15 lecture exported as UTC instants: 06:15Z in summer time, 07:15Z after it.
  const utc = Array.from({ length: 12 }, (_, week) => {
    const startMs = Date.UTC(2026, 8, 7 + week * 7, 6, 15) + (week >= 7 ? HOUR : 0);
    const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
    return vevent({
      UID: `utc-${week}`,
      SUMMARY: 'Linear algebra',
      DTSTART: stamp(startMs),
      DTEND: stamp(startMs + 1.75 * HOUR),
    });
  });

  it('are judged in the importer’s own zone, so a run across the clock change holds', () => {
    const folded = fold(utc);

    expect(folded).toHaveLength(1);
    expect(folded[0]).toMatchObject({ rrule: 'FREQ=WEEKLY;COUNT=12', tz: TZ });
    expect(instants(folded[0]!)).toEqual(original(utc));
  });
});

describe('foldRepeats: what is not a run', () => {
  it('leaves two alone: three is the least that is obvious', () => {
    expect(fold([lecture(0), lecture(1)]).map((event) => event.rrule)).toEqual([null, null]);
  });

  it('ends a run at a missed week, and what follows can be a run of its own', () => {
    const folded = fold([0, 1, 2, 4, 5, 6].map((week) => lecture(week)));

    expect(folded.map((event) => event.rrule)).toEqual([
      'FREQ=WEEKLY;COUNT=3',
      'FREQ=WEEKLY;COUNT=3',
    ]);
    expect(folded.flatMap(instants)).toEqual(original([0, 1, 2, 4, 5, 6].map((w) => lecture(w))));
  });

  it('leaves a week in another room out, and folds nothing it would split into pairs', () => {
    const weeks = [
      lecture(0),
      lecture(1),
      lecture(2, { LOCATION: 'Hall A1' }),
      lecture(3),
      lecture(4),
    ];

    expect(fold(weeks).map((event) => event.rrule)).toEqual([null, null, null, null, null]);
  });

  it('leaves a week at another time out of the run', () => {
    const weeks = [
      lecture(0),
      lecture(1),
      lecture(2),
      lecture(3, { [`DTSTART;TZID=${TZ}`]: local(21, 9), [`DTEND;TZID=${TZ}`]: local(21, 10, 45) }),
    ];
    const folded = fold(weeks);

    expect(folded.map((event) => event.rrule)).toEqual(['FREQ=WEEKLY;COUNT=3', null]);
  });

  it('does not merge events whose alerts differ', () => {
    const alarm = 'BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nEND:VALARM';
    const withAlarm = lecture(1).replace('END:VEVENT', `${alarm}\r\nEND:VEVENT`);

    expect(fold([lecture(0), withAlarm, lecture(2)]).every((e) => e.rrule === null)).toBe(true);
  });

  it('leaves a series the file already wrote as it is, and keeps it out of any run', () => {
    // Counted as one of the run, week 1 would make weeks 0–2 a run of three.
    const series = lecture(1, { RRULE: 'FREQ=WEEKLY;COUNT=2', UID: 'series' });
    const folded = fold([lecture(0), series, lecture(2)]);

    expect(folded.map((event) => [event.uid, event.rrule])).toEqual([
      ['lecture-0-0@faculty', null],
      ['series', 'FREQ=WEEKLY;COUNT=2'],
      ['lecture-0-2@faculty', null],
    ]);
  });
});

describe('foldRepeats: a student’s week', () => {
  // Monday and Thursday lectures of one course, and a Wednesday lab of another, for six weeks.
  const timetable = Array.from({ length: 6 }, (_, week) => [
    lecture(week),
    lecture(week, {}, 3),
    lecture(week, { SUMMARY: 'Programming lab', LOCATION: 'Lab 2' }, 2),
  ]).flat();

  it('folds each day’s course into its own series', () => {
    const folded = fold(timetable);

    expect(folded.map((event) => [event.title, event.rrule])).toEqual([
      ['Linear algebra', 'FREQ=WEEKLY;COUNT=6'],
      ['Linear algebra', 'FREQ=WEEKLY;COUNT=6'],
      ['Programming lab', 'FREQ=WEEKLY;COUNT=6'],
    ]);
    expect(folded.flatMap(instants).sort((a, b) => a - b)).toEqual(original(timetable));
  });
});

describe('foldRepeats: a monthly run', () => {
  const months = [9, 10, 11, 12].map((month) =>
    vevent({
      UID: `club-${month}`,
      SUMMARY: 'Chess club',
      [`DTSTART;TZID=${TZ}`]: `2026${String(month).padStart(2, '0')}15T180000`,
      [`DTEND;TZID=${TZ}`]: `2026${String(month).padStart(2, '0')}15T200000`,
    }),
  );

  it('on the same day of each month becomes one series', () => {
    const folded = fold(months);

    expect(folded).toHaveLength(1);
    expect(folded[0]).toMatchObject({ uid: 'club-9', rrule: 'FREQ=MONTHLY;COUNT=4' });
    expect(instants(folded[0]!)).toEqual(original(months));
  });
});

describe('foldRepeats: all-day events', () => {
  it('fold the same way', () => {
    const weeks = Array.from({ length: 4 }, (_, week) =>
      vevent({
        UID: `bins-${week}`,
        SUMMARY: 'Bins out',
        'DTSTART;VALUE=DATE': local(week * 7, 0).slice(0, 8),
        'DTEND;VALUE=DATE': local(week * 7 + 1, 0).slice(0, 8),
      }),
    );
    const folded = fold(weeks);

    expect(folded).toHaveLength(1);
    expect(folded[0]).toMatchObject({ all_day: true, rrule: 'FREQ=WEEKLY;COUNT=4' });
    expect(instants(folded[0]!)).toEqual(original(weeks));
    expect(Date.parse(folded[0]!.end_utc) - Date.parse(folded[0]!.start_utc)).toBe(DAY);
  });
});
