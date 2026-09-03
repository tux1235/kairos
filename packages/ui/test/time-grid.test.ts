import { describe, expect, it } from 'vitest';
import { zonedToInstant } from '@kairos/core';
import { buildTimeGrid, slackIntervals, startOfWeekKey } from '../src/calendar/time-grid';
import type { TimeGridPlacement } from '../src/calendar/time-grid';
import type { GridEvent, TimeGrid, TimeGridColumn } from '../src/calendar/time-grid';

const ZAGREB = 'Europe/Zagreb';
/** 2026's EU transitions: 29 Mar is a 23-hour day, 25 Oct a 25-hour one. */
const SPRING_FORWARD = '2026-03-29';
const FALL_BACK = '2026-10-25';

/** A local wall-clock time in `ZAGREB`, as the UTC instant the grid consumes. */
function at(dateKey: string, hour: number, minute = 0): number {
  const [year, month, day] = dateKey.split('-').map(Number) as [number, number, number];
  return zonedToInstant({ year, month, day, hour, minute, second: 0 }, ZAGREB);
}

function event(
  partial: Partial<GridEvent> & Pick<GridEvent, 'id' | 'startMs' | 'endMs'>,
): GridEvent {
  return { title: partial.id, allDay: false, colour: '#000000', ...partial };
}

function column(grid: TimeGrid, key: string): TimeGridColumn {
  const found = grid.columns.find((candidate) => candidate.key === key);
  if (!found) throw new Error('No column ' + key + ' in the grid');
  return found;
}

function placement(grid: TimeGrid, key: string, id: string) {
  const found = column(grid, key).timed.find((candidate) => candidate.event.id === id);
  if (!found) throw new Error('Event ' + id + ' is not placed in column ' + key);
  return found;
}

function build(options: {
  start: string;
  dayCount?: number;
  events?: readonly GridEvent[];
}): TimeGrid {
  return buildTimeGrid({
    start: options.start,
    dayCount: options.dayCount ?? 1,
    timeZone: ZAGREB,
    events: options.events,
  });
}

describe('buildTimeGrid — shape', () => {
  it('produces one column per day, in order, starting at the requested day', () => {
    const grid = build({ start: '2026-09-01', dayCount: 7 });
    expect(grid.columns.map((day) => day.key)).toEqual([
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
      '2026-09-05',
      '2026-09-06',
      '2026-09-07',
    ]);
  });

  it('serves the day and three-day views from the same builder', () => {
    expect(build({ start: '2026-09-01', dayCount: 1 }).columns).toHaveLength(1);
    expect(build({ start: '2026-09-01', dayCount: 3 }).columns).toHaveLength(3);
  });

  it('labels each column with its civil date and weekday', () => {
    const day = column(build({ start: '2026-09-01' }), '2026-09-01');
    expect(day).toMatchObject({ year: 2026, month: 9, day: 1, weekday: 2 });
  });

  it('crosses a month boundary without renumbering', () => {
    const grid = build({ start: '2026-09-29', dayCount: 4 });
    expect(grid.columns.map((day) => day.key)).toEqual([
      '2026-09-29',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
    ]);
  });

  it('spans a column from one local midnight to the next', () => {
    const day = column(build({ start: '2026-09-01' }), '2026-09-01');
    expect(day.startMs).toBe(at('2026-09-01', 0));
    expect(day.endMs).toBe(at('2026-09-02', 0));
  });

  it('rejects a day count below one', () => {
    expect(() => build({ start: '2026-09-01', dayCount: 0 })).toThrow(/dayCount/);
  });

  it('rejects a start that is not a civil date', () => {
    expect(() => build({ start: '01/09/2026' })).toThrow(/YYYY-MM-DD/);
  });
});

describe('buildTimeGrid — day length and hour rows across DST', () => {
  it('is 24 hours of rows on an ordinary day', () => {
    const day = column(build({ start: '2026-09-01' }), '2026-09-01');
    expect(day.lengthMinutes).toBe(1440);
    expect(day.hours).toHaveLength(24);
    expect(day.hours.map((row) => row.hour)).toEqual([...Array(24).keys()]);
    expect(day.hours.map((row) => row.offsetMinute)).toEqual(
      [...Array(24).keys()].map((h) => h * 60),
    );
  });

  it('drops the hour that never happens on a spring-forward day', () => {
    const day = column(build({ start: SPRING_FORWARD }), SPRING_FORWARD);
    expect(day.lengthMinutes).toBe(23 * 60);
    expect(day.hours).toHaveLength(23);
    // Clocks jump 02:00 to 03:00, so there is no 02:00 row to draw.
    expect(day.hours.map((row) => row.hour)).toEqual([
      0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
    ]);
    expect(day.hours[2]).toEqual({ hour: 3, offsetMinute: 120 });
  });

  it('draws the repeated hour twice on a fall-back day', () => {
    const day = column(build({ start: FALL_BACK }), FALL_BACK);
    expect(day.lengthMinutes).toBe(25 * 60);
    expect(day.hours).toHaveLength(25);
    expect(day.hours.map((row) => row.hour).filter((hour) => hour === 2)).toEqual([2, 2]);
    // The second 02:00 is a real hour further down the column than the first.
    expect(day.hours[2]).toEqual({ hour: 2, offsetMinute: 120 });
    expect(day.hours[3]).toEqual({ hour: 2, offsetMinute: 180 });
  });

  it('keeps every hour row inside its own column', () => {
    for (const key of ['2026-09-01', SPRING_FORWARD, FALL_BACK]) {
      const day = column(build({ start: key }), key);
      for (const row of day.hours) {
        expect(row.offsetMinute).toBeGreaterThanOrEqual(0);
        expect(row.offsetMinute).toBeLessThan(day.lengthMinutes);
      }
    }
  });
});

describe('buildTimeGrid — timed placement', () => {
  it('places an event at its local wall-clock offset', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({ id: 'standup', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 10, 30) }),
      ],
    });
    expect(placement(grid, '2026-09-01', 'standup')).toMatchObject({
      startMinute: 9 * 60,
      endMinute: 10 * 60 + 30,
      continuesBefore: false,
      continuesAfter: false,
    });
  });

  it('reads the viewer zone, not the event zone: the same instant moves column', () => {
    // 23:30 UTC on 1 Sep is 01:30 on 2 Sep in Zagreb (UTC+2).
    const grid = build({
      start: '2026-09-01',
      dayCount: 2,
      events: [
        event({
          id: 'late',
          startMs: Date.UTC(2026, 8, 1, 23, 30),
          endMs: Date.UTC(2026, 8, 2, 0, 30),
        }),
      ],
    });
    expect(column(grid, '2026-09-01').timed).toHaveLength(0);
    expect(placement(grid, '2026-09-02', 'late').startMinute).toBe(90);
  });

  it('places hour rows and events on one scale, so a DST event lines up with its row', () => {
    // 01:00 to 04:00 local on the spring-forward day is only two real hours long, but it must
    // still start on the 01:00 row and finish on the 04:00 row.
    const grid = build({
      start: SPRING_FORWARD,
      events: [event({ id: 'gap', startMs: at(SPRING_FORWARD, 1), endMs: at(SPRING_FORWARD, 4) })],
    });
    const day = column(grid, SPRING_FORWARD);
    const placed = placement(grid, SPRING_FORWARD, 'gap');
    const rowFor = (hour: number) => day.hours.find((row) => row.hour === hour)?.offsetMinute;
    expect(placed.startMinute).toBe(rowFor(1));
    expect(placed.endMinute).toBe(rowFor(4));
    expect(placed.endMinute - placed.startMinute).toBe(120);
  });

  it('clips an event that crosses midnight into each day it touches', () => {
    const grid = build({
      start: '2026-09-01',
      dayCount: 2,
      events: [
        event({ id: 'nightshift', startMs: at('2026-09-01', 22), endMs: at('2026-09-02', 6) }),
      ],
    });
    expect(placement(grid, '2026-09-01', 'nightshift')).toMatchObject({
      startMinute: 22 * 60,
      endMinute: 1440,
      continuesBefore: false,
      continuesAfter: true,
    });
    expect(placement(grid, '2026-09-02', 'nightshift')).toMatchObject({
      startMinute: 0,
      endMinute: 6 * 60,
      continuesBefore: true,
      continuesAfter: false,
    });
  });

  it('clips an event that started before the grid opens', () => {
    const grid = build({
      start: '2026-09-02',
      events: [event({ id: 'ongoing', startMs: at('2026-09-01', 20), endMs: at('2026-09-02', 3) })],
    });
    expect(placement(grid, '2026-09-02', 'ongoing')).toMatchObject({
      startMinute: 0,
      endMinute: 180,
      continuesBefore: true,
    });
  });

  it('treats the end as exclusive, so an event ending at midnight leaves the next day empty', () => {
    const grid = build({
      start: '2026-09-01',
      dayCount: 2,
      events: [event({ id: 'evening', startMs: at('2026-09-01', 18), endMs: at('2026-09-02', 0) })],
    });
    expect(placement(grid, '2026-09-01', 'evening').endMinute).toBe(1440);
    expect(column(grid, '2026-09-02').timed).toHaveLength(0);
  });

  it('keeps a zero-length event on its own start day', () => {
    const grid = build({
      start: '2026-09-01',
      events: [event({ id: 'ping', startMs: at('2026-09-01', 14), endMs: at('2026-09-01', 14) })],
    });
    expect(placement(grid, '2026-09-01', 'ping')).toMatchObject({
      startMinute: 840,
      endMinute: 840,
    });
  });

  it('ignores events entirely outside the grid', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({ id: 'before', startMs: at('2026-08-20', 9), endMs: at('2026-08-20', 10) }),
        event({ id: 'after', startMs: at('2026-09-20', 9), endMs: at('2026-09-20', 10) }),
      ],
    });
    expect(column(grid, '2026-09-01').timed).toHaveLength(0);
  });

  it('orders a column by start time, then title, then id', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({
          id: 'c',
          title: 'Beta',
          startMs: at('2026-09-01', 11),
          endMs: at('2026-09-01', 12),
        }),
        event({
          id: 'b',
          title: 'Alpha',
          startMs: at('2026-09-01', 9),
          endMs: at('2026-09-01', 10),
        }),
        event({
          id: 'a',
          title: 'Alpha',
          startMs: at('2026-09-01', 9),
          endMs: at('2026-09-01', 10),
        }),
      ],
    });
    expect(column(grid, '2026-09-01').timed.map((placed) => placed.event.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});

describe('buildTimeGrid — the all-day band', () => {
  it('lifts all-day events out of the timed area into the band', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({
          id: 'holiday',
          allDay: true,
          startMs: at('2026-09-01', 0),
          endMs: at('2026-09-02', 0),
        }),
      ],
    });
    const day = column(grid, '2026-09-01');
    expect(day.timed).toHaveLength(0);
    expect(day.allDay.map((banded) => banded.id)).toEqual(['holiday']);
  });

  it('repeats a multi-day all-day event in every column it covers', () => {
    const grid = build({
      start: '2026-09-01',
      dayCount: 4,
      events: [
        event({
          id: 'trip',
          allDay: true,
          startMs: at('2026-09-01', 0),
          endMs: at('2026-09-04', 0),
        }),
      ],
    });
    expect(grid.columns.map((day) => day.allDay.length)).toEqual([1, 1, 1, 0]);
  });
});

describe('buildTimeGrid — overlap resolution', () => {
  const lanes = (grid: TimeGrid, key: string) =>
    column(grid, key).timed.map((placed) => [placed.event.id, placed.column, placed.columnCount]);

  it('gives a lone event the full width', () => {
    const grid = build({
      start: '2026-09-01',
      events: [event({ id: 'solo', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 10) })],
    });
    expect(lanes(grid, '2026-09-01')).toEqual([['solo', 0, 1]]);
  });

  it('splits two overlapping events into two lanes', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({ id: 'a', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 11) }),
        event({ id: 'b', startMs: at('2026-09-01', 10), endMs: at('2026-09-01', 12) }),
      ],
    });
    expect(lanes(grid, '2026-09-01')).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ]);
  });

  it('leaves back-to-back events full width — a shared edge is not an overlap', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({ id: 'a', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 10) }),
        event({ id: 'b', startMs: at('2026-09-01', 10), endMs: at('2026-09-01', 11) }),
      ],
    });
    expect(lanes(grid, '2026-09-01')).toEqual([
      ['a', 0, 1],
      ['b', 0, 1],
    ]);
  });

  it('reuses a lane once it is free inside a cluster', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({ id: 'long', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 13) }),
        event({ id: 'first', startMs: at('2026-09-01', 9, 30), endMs: at('2026-09-01', 10, 30) }),
        event({ id: 'second', startMs: at('2026-09-01', 11), endMs: at('2026-09-01', 12) }),
      ],
    });
    expect(lanes(grid, '2026-09-01')).toEqual([
      ['long', 0, 2],
      ['first', 1, 2],
      ['second', 1, 2],
    ]);
  });

  it('widens a cluster to fit its worst moment', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({ id: 'a', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 12) }),
        event({ id: 'b', startMs: at('2026-09-01', 9, 30), endMs: at('2026-09-01', 12) }),
        event({ id: 'c', startMs: at('2026-09-01', 10), endMs: at('2026-09-01', 12) }),
      ],
    });
    expect(lanes(grid, '2026-09-01')).toEqual([
      ['a', 0, 3],
      ['b', 1, 3],
      ['c', 2, 3],
    ]);
  });

  it('sizes each cluster independently', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({ id: 'morning-a', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 10) }),
        event({ id: 'morning-b', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 10) }),
        event({ id: 'afternoon', startMs: at('2026-09-01', 15), endMs: at('2026-09-01', 16) }),
      ],
    });
    expect(lanes(grid, '2026-09-01')).toEqual([
      ['morning-a', 0, 2],
      ['morning-b', 1, 2],
      ['afternoon', 0, 1],
    ]);
  });

  it('does not let a zero-length event widen the event it touches', () => {
    const grid = build({
      start: '2026-09-01',
      events: [
        event({ id: 'meeting', startMs: at('2026-09-01', 9), endMs: at('2026-09-01', 10) }),
        event({ id: 'ping', startMs: at('2026-09-01', 10), endMs: at('2026-09-01', 10) }),
      ],
    });
    expect(lanes(grid, '2026-09-01')).toEqual([
      ['meeting', 0, 1],
      ['ping', 0, 1],
    ]);
  });

  it('resolves lanes per column, so a night shift is judged against each day it lands in', () => {
    const grid = build({
      start: '2026-09-01',
      dayCount: 2,
      events: [
        event({ id: 'nightshift', startMs: at('2026-09-01', 22), endMs: at('2026-09-02', 6) }),
        event({ id: 'breakfast', startMs: at('2026-09-02', 5), endMs: at('2026-09-02', 6) }),
      ],
    });
    expect(lanes(grid, '2026-09-01')).toEqual([['nightshift', 0, 1]]);
    expect(lanes(grid, '2026-09-02')).toEqual([
      ['nightshift', 0, 2],
      ['breakfast', 1, 2],
    ]);
  });

  it('handles a 40-event day without collapsing lanes (the P2 density case)', () => {
    const events = Array.from({ length: 40 }, (_, index) =>
      event({
        id: 'e' + String(index).padStart(2, '0'),
        startMs: at('2026-09-01', 9) + index * 60_000,
        endMs: at('2026-09-01', 17),
      }),
    );
    const day = column(build({ start: '2026-09-01', events }), '2026-09-01');
    expect(day.timed).toHaveLength(40);
    expect(day.timed.map((placed) => placed.column)).toEqual([...Array(40).keys()]);
    for (const placed of day.timed) expect(placed.columnCount).toBe(40);
  });
});

describe('startOfWeekKey', () => {
  // 14 September 2026 is a Monday, so the week it starts is the one every case below lands in.
  it('walks back to the configured first day of the week', () => {
    expect(startOfWeekKey('2026-09-17', 1)).toBe('2026-09-14');
    expect(startOfWeekKey('2026-09-17', 0)).toBe('2026-09-13');
  });

  it('leaves a date that already is the first day alone', () => {
    expect(startOfWeekKey('2026-09-14', 1)).toBe('2026-09-14');
    expect(startOfWeekKey('2026-09-13', 0)).toBe('2026-09-13');
  });

  it('treats Sunday as the end of a Monday week, not the start of the next', () => {
    expect(startOfWeekKey('2026-09-20', 1)).toBe('2026-09-14');
  });

  it('crosses a month and a year boundary', () => {
    expect(startOfWeekKey('2026-10-01', 1)).toBe('2026-09-28');
    expect(startOfWeekKey('2027-01-01', 1)).toBe('2026-12-28');
  });

  it('is civil arithmetic, so a DST week starts where the calendar says', () => {
    expect(startOfWeekKey(FALL_BACK, 1)).toBe('2026-10-19');
    expect(startOfWeekKey(SPRING_FORWARD, 1)).toBe('2026-03-23');
  });

  it('refuses anything that is not a civil date', () => {
    expect(() => startOfWeekKey('2026-9-1', 1)).toThrow(RangeError);
  });
});

describe('slackIntervals', () => {
  const placed = (startMinute: number, endMinute: number) =>
    ({
      event: {
        id: `${startMinute}`,
        title: 'x',
        startMs: 0,
        endMs: 0,
        allDay: false,
        colour: '#3B82F6',
      },
      startMinute,
      endMinute,
      continuesBefore: false,
      continuesAfter: false,
      column: 0,
      columnCount: 1,
    }) satisfies TimeGridPlacement;

  it('returns the gaps between appointments, and nothing either side of them', () => {
    // A cord runs from one member to another. The hours before the first appointment and after
    // the last are not held by anything, so they are not drawn.
    expect(slackIntervals([placed(540, 600), placed(720, 780)])).toEqual([
      { startMinute: 600, endMinute: 720 },
    ]);
  });

  it('has nothing to say about a day with fewer than two appointments', () => {
    expect(slackIntervals([])).toEqual([]);
    expect(slackIntervals([placed(540, 600)])).toEqual([]);
  });

  it('merges overlapping appointments first, so a gap is a gap in the day', () => {
    // Two overlapping meetings and a third later: the free time is after the *union* of the
    // first two, not after whichever of them the list happens to hold first.
    expect(slackIntervals([placed(540, 660), placed(600, 720), placed(840, 900)])).toEqual([
      { startMinute: 720, endMinute: 840 },
    ]);
  });

  it('reports nothing between appointments that touch', () => {
    expect(slackIntervals([placed(540, 600), placed(600, 660)])).toEqual([]);
  });

  it('is not fooled by a long appointment that swallows a later one', () => {
    expect(slackIntervals([placed(540, 1200), placed(600, 660), placed(1260, 1320)])).toEqual([
      { startMinute: 1200, endMinute: 1260 },
    ]);
  });
});
