/**
 * The agenda's bucketing (FR-4).
 *
 * `AgendaView` draws what this decides; everything that can go wrong about *which day an event
 * is on* is decided here, where it can be asserted in one line rather than read off a screen.
 * It is the same seam `month-grid.test.ts` sits on, and it asks the same three questions: does a
 * UTC instant land on the right local day, does a span cover every day it touches, and does a
 * DST day still behave.
 */
import { describe, expect, it } from 'vitest';
import { buildAgenda, openingDay } from '../src/calendar/agenda';
import type { GridEvent } from '../src/calendar/month-grid';

const ZAGREB = 'Europe/Zagreb';
const HOUR = 3_600_000;
/** Local Zagreb midnight, 10 September 2026 (CEST, UTC+2). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);

function event(overrides: Partial<GridEvent> & { id: string }): GridEvent {
  const startMs = overrides.startMs ?? SEP_10 + 9 * HOUR;
  return {
    title: 'Standup',
    allDay: false,
    colour: '#3B82F6',
    endMs: startMs + HOUR,
    ...overrides,
    startMs,
  };
}

function agenda(events: GridEvent[], from = '2026-09-10', dayCount = 7) {
  return buildAgenda({ from, dayCount, timeZone: ZAGREB, events });
}

/** The ids on each day, in the order the list will draw them. */
function shape(days: ReturnType<typeof agenda>) {
  return days.map((day) => [day.key, day.events.map((it) => it.id).join(' ')]);
}

describe('which day an event lands on', () => {
  it('files it under the local day it starts, not the UTC one', () => {
    // 23:30 UTC on the 9th is 01:30 on the 10th in Zagreb. A viewer's day is the viewer's.
    const late = event({ id: 'late', startMs: SEP_10 + 1.5 * HOUR });

    expect(shape(agenda([late]))).toEqual([['2026-09-10', 'late']]);
  });

  it('draws nothing for a day with nothing on it', () => {
    const day12 = event({ id: 'a', startMs: SEP_10 + 2 * 24 * HOUR + 9 * HOUR });

    // Two clear days are not two empty heads: a list of dates with no events under them is a
    // calendar pretending to be busy.
    expect(shape(agenda([day12]))).toEqual([['2026-09-12', 'a']]);
  });

  it('returns nothing at all when the window is empty', () => {
    expect(agenda([])).toEqual([]);
  });

  it('runs forwards', () => {
    const first = event({ id: 'first' });
    const third = event({ id: 'third', startMs: SEP_10 + 2 * 24 * HOUR });

    expect(shape(agenda([third, first])).map(([key]) => key)).toEqual(['2026-09-10', '2026-09-12']);
  });
});

describe('the window', () => {
  it('covers exactly `dayCount` days from `from`', () => {
    const inside = event({ id: 'inside', startMs: SEP_10 + 2 * 24 * HOUR });
    const justOutside = event({ id: 'outside', startMs: SEP_10 + 3 * 24 * HOUR });

    expect(shape(agenda([inside, justOutside], '2026-09-10', 3))).toEqual([
      ['2026-09-12', 'inside'],
    ]);
  });

  it('leaves out what ended before it began', () => {
    const yesterday = event({ id: 'gone', startMs: SEP_10 - 12 * HOUR });

    expect(agenda([yesterday])).toEqual([]);
  });

  it('shows the days a straddling event spends inside the window, and no others', () => {
    // Starts two days before the window and runs into its second day.
    const trip = event({
      id: 'trip',
      startMs: SEP_10 - 2 * 24 * HOUR,
      endMs: SEP_10 + 24 * HOUR + 12 * HOUR,
    });

    expect(shape(agenda([trip]))).toEqual([
      ['2026-09-10', 'trip'],
      ['2026-09-11', 'trip'],
    ]);
  });
});

describe('an event that spans days', () => {
  it('appears under every day it touches, not only the one it starts on', () => {
    const conference = event({
      id: 'conf',
      startMs: SEP_10 + 9 * HOUR,
      endMs: SEP_10 + 2 * 24 * HOUR + 17 * HOUR,
    });

    expect(shape(agenda([conference]))).toEqual([
      ['2026-09-10', 'conf'],
      ['2026-09-11', 'conf'],
      ['2026-09-12', 'conf'],
    ]);
  });

  it('stops on the day it was still running when it ends at midnight', () => {
    const evening = event({ id: 'late', startMs: SEP_10 + 22 * HOUR, endMs: SEP_10 + 24 * HOUR });

    expect(shape(agenda([evening]))).toEqual([['2026-09-10', 'late']]);
  });

  it('gives a zero-length event its own day anyway', () => {
    const marker = event({ id: 'mark', startMs: SEP_10 + 9 * HOUR, endMs: SEP_10 + 9 * HOUR });

    expect(shape(agenda([marker]))).toEqual([['2026-09-10', 'mark']]);
  });
});

describe('the order within one day', () => {
  it('puts all-day events above timed ones', () => {
    const timed = event({ id: 'timed', startMs: SEP_10 + 9 * HOUR });
    const holiday = event({
      id: 'holiday',
      allDay: true,
      startMs: SEP_10,
      endMs: SEP_10 + 24 * HOUR,
    });

    expect(shape(agenda([timed, holiday]))).toEqual([['2026-09-10', 'holiday timed']]);
  });

  it('runs the timed ones by their start', () => {
    const late = event({ id: 'late', startMs: SEP_10 + 16 * HOUR });
    const early = event({ id: 'early', startMs: SEP_10 + 8 * HOUR });

    expect(shape(agenda([late, early]))).toEqual([['2026-09-10', 'early late']]);
  });

  it('breaks a tie by title, so a day of 09:00 meetings has a stable order', () => {
    const nine = SEP_10 + 9 * HOUR;
    const b = event({ id: 'b', title: 'Budget', startMs: nine });
    const a = event({ id: 'a', title: 'Anna', startMs: nine });

    expect(shape(agenda([b, a]))).toEqual([['2026-09-10', 'a b']]);
  });
});

describe('a day that is not 24 hours long', () => {
  it('files an event on the spring-forward day under that day', () => {
    // Zagreb loses 02:00–03:00 on 29 March 2026. Local midnight is 23:00 UTC on the 28th.
    const marchMidnight = Date.UTC(2026, 2, 28, 23);
    const morning = event({ id: 'dst', startMs: marchMidnight + 3.5 * HOUR });

    expect(
      shape(
        buildAgenda({
          from: '2026-03-29',
          dayCount: 2,
          timeZone: ZAGREB,
          events: [morning],
        }),
      ),
    ).toEqual([['2026-03-29', 'dst']]);
  });

  it('files an event in the repeated hour of the fall-back day under that day', () => {
    // Zagreb repeats 02:00–03:00 on 25 October 2026; the second pass is 01:30 UTC.
    const octoberMidnight = Date.UTC(2026, 9, 24, 22);
    const repeated = event({ id: 'twice', startMs: octoberMidnight + 3.5 * HOUR });

    expect(
      shape(
        buildAgenda({
          from: '2026-10-25',
          dayCount: 2,
          timeZone: ZAGREB,
          events: [repeated],
        }),
      ),
    ).toEqual([['2026-10-25', 'twice']]);
  });
});

describe('what each day carries', () => {
  it('names itself by its civil fields, so a head can be written without a zone', () => {
    const [first] = agenda([event({ id: 'a' })]);

    expect(first).toMatchObject({
      key: '2026-09-10',
      year: 2026,
      month: 9,
      day: 10,
      // Thursday.
      weekday: 4,
    });
  });
});

describe('the day the list opens on (#654)', () => {
  const DAY = 24 * HOUR;
  // Something on the 10th, the 12th and the 14th of September.
  const days = agenda(
    [
      event({ id: 'a' }),
      event({ id: 'b', startMs: SEP_10 + 2 * DAY + 9 * HOUR }),
      event({ id: 'c', startMs: SEP_10 + 4 * DAY + 9 * HOUR }),
    ],
    '2026-09-01',
    30,
  );

  it('is the day asked for when something is on it', () => {
    expect(openingDay(days, '2026-09-12')).toBe('2026-09-12');
  });

  it('is the next day with something on it when the day asked for is empty', () => {
    expect(openingDay(days, '2026-09-11')).toBe('2026-09-12');
  });

  it('is the end of the list when nothing comes after it', () => {
    expect(openingDay(days, '2026-09-20')).toBe('end');
  });

  it('is the top of the list when nothing is asked for', () => {
    expect(openingDay(days, undefined)).toBeUndefined();
  });
});
