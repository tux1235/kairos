import { describe, expect, it } from 'vitest';
import { detectSeriesConflicts, expandSeriesToBusyEvents } from '../src/index.js';
import type { EventSeries } from '../src/index.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// 2026-01-05 is a Monday.
function series(
  id: string,
  day: number,
  hour: number,
  durationMs: number,
  overrides: Partial<EventSeries> = {},
): EventSeries {
  return {
    id,
    dtstart: { year: 2026, month: 1, day, hour, minute: 0, second: 0 },
    timeZone: 'UTC',
    durationMs,
    allDay: false,
    busyStatus: 'busy',
    ...overrides,
  };
}

describe('expandSeriesToBusyEvents (#156)', () => {
  const range = { rangeStart: Date.UTC(2026, 0, 5), rangeEnd: Date.UTC(2026, 0, 12) };

  it('expands a single non-recurring event inside the range to one BusyEvent', () => {
    const s = series('a', 5, 9, HOUR);
    const expected = {
      id: 'a#' + Date.UTC(2026, 0, 5, 9),
      startMs: Date.UTC(2026, 0, 5, 9),
      endMs: Date.UTC(2026, 0, 5, 10),
      allDay: false,
      busyStatus: 'busy',
    };
    expect(expandSeriesToBusyEvents([s], range)).toEqual([expected]);
  });

  it('excludes a non-recurring event entirely outside the range', () => {
    const s = series('a', 20, 9, HOUR);
    expect(expandSeriesToBusyEvents([s], range)).toEqual([]);
  });

  it('includes an event that starts before the range but overlaps into it, unclipped', () => {
    const s = series('a', 4, 23, 4 * HOUR); // 2026-01-04 23:00 -> 2026-01-05 03:00
    const [busy] = expandSeriesToBusyEvents([s], range);
    expect(busy).toEqual({
      id: 'a#' + Date.UTC(2026, 0, 4, 23),
      startMs: Date.UTC(2026, 0, 4, 23),
      endMs: Date.UTC(2026, 0, 5, 3),
      allDay: false,
      busyStatus: 'busy',
    });
  });

  it('excludes an event that only touches the range start — half-open, like everywhere else here', () => {
    const s = series('a', 4, 23, HOUR); // ends exactly at 2026-01-05 00:00, the range start
    expect(expandSeriesToBusyEvents([s], range)).toEqual([]);
  });

  it('excludes an event that starts exactly at the range end', () => {
    const s = series('a', 12, 0, HOUR); // range end
    expect(expandSeriesToBusyEvents([s], range)).toEqual([]);
  });

  it('expands a recurring series into one BusyEvent per occurrence inside the range', () => {
    const s = series('a', 5, 9, HOUR, {
      rule: { freq: 'DAILY', interval: 1, wkst: 1 },
    });
    const result = expandSeriesToBusyEvents([s], range);
    expect(result.map((e) => e.id)).toEqual([
      'a#' + Date.UTC(2026, 0, 5, 9),
      'a#' + Date.UTC(2026, 0, 6, 9),
      'a#' + Date.UTC(2026, 0, 7, 9),
      'a#' + Date.UTC(2026, 0, 8, 9),
      'a#' + Date.UTC(2026, 0, 9, 9),
      'a#' + Date.UTC(2026, 0, 10, 9),
      'a#' + Date.UTC(2026, 0, 11, 9),
    ]);
    expect(result.every((e) => e.endMs - e.startMs === HOUR)).toBe(true);
  });

  it('works with an unbounded rule (no COUNT/UNTIL) because the range supplies the bound', () => {
    const s = series('a', 5, 9, HOUR, { rule: { freq: 'WEEKLY', interval: 1, wkst: 1 } });
    expect(() => expandSeriesToBusyEvents([s], range)).not.toThrow();
    expect(expandSeriesToBusyEvents([s], range)).toHaveLength(1);
  });

  it('carries allDay and busyStatus through onto every occurrence', () => {
    const s = series('a', 5, 0, DAY, {
      allDay: true,
      busyStatus: 'free',
      rule: { freq: 'DAILY', interval: 1, count: 2, wkst: 1 },
    });
    const result = expandSeriesToBusyEvents([s], range);
    expect(result).toEqual([
      {
        id: 'a#' + Date.UTC(2026, 0, 5),
        startMs: Date.UTC(2026, 0, 5),
        endMs: Date.UTC(2026, 0, 6),
        allDay: true,
        busyStatus: 'free',
      },
      {
        id: 'a#' + Date.UTC(2026, 0, 6),
        startMs: Date.UTC(2026, 0, 6),
        endMs: Date.UTC(2026, 0, 7),
        allDay: true,
        busyStatus: 'free',
      },
    ]);
  });

  it('keeps series in input order, each series chronological within itself', () => {
    const first = series('first', 5, 9, HOUR, {
      rule: { freq: 'DAILY', interval: 1, count: 2, wkst: 1 },
    });
    const second = series('second', 6, 9, HOUR);
    const result = expandSeriesToBusyEvents([first, second], range);
    expect(result.map((e) => e.id)).toEqual([
      'first#' + Date.UTC(2026, 0, 5, 9),
      'first#' + Date.UTC(2026, 0, 6, 9),
      'second#' + Date.UTC(2026, 0, 6, 9),
    ]);
  });
});

describe('detectSeriesConflicts (#156)', () => {
  const range = { rangeStart: Date.UTC(2026, 0, 5), rangeEnd: Date.UTC(2026, 0, 12) };

  it('flags two occurrences of different series that overlap', () => {
    const a = series('a', 5, 9, 2 * HOUR);
    const b = series('b', 5, 10, HOUR);
    const conflicts = detectSeriesConflicts([a, b], range);
    expect(conflicts).toEqual([
      {
        eventA: 'a#' + Date.UTC(2026, 0, 5, 9),
        eventB: 'b#' + Date.UTC(2026, 0, 5, 10),
        overlap: { startMs: Date.UTC(2026, 0, 5, 10), endMs: Date.UTC(2026, 0, 5, 11) },
      },
    ]);
  });

  it('flags a conflict against just one occurrence of a recurring series, not all of them', () => {
    const daily = series('daily', 5, 9, HOUR, {
      rule: { freq: 'DAILY', interval: 1, count: 3, wkst: 1 },
    });
    const oneOff = series('oneOff', 6, 9, HOUR);
    const conflicts = detectSeriesConflicts([daily, oneOff], range);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.eventA).toBe('daily#' + Date.UTC(2026, 0, 6, 9));
    expect(conflicts[0]?.eventB).toBe('oneOff#' + Date.UTC(2026, 0, 6, 9));
  });

  it('does not flag an all-day series against anything — ADR-008: still ignored by conflict detection', () => {
    const allDay = series('allDay', 5, 0, DAY, { allDay: true, busyStatus: 'busy' });
    const timed = series('timed', 5, 9, HOUR);
    expect(detectSeriesConflicts([allDay, timed], range)).toEqual([]);
  });

  it('is empty when nothing overlaps', () => {
    const a = series('a', 5, 9, HOUR);
    const b = series('b', 5, 11, HOUR);
    expect(detectSeriesConflicts([a, b], range)).toEqual([]);
  });
});
