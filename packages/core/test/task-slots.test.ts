import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TASK_MINUTES,
  computeTrueFreeTime,
  suggestTaskSlots,
  taskDeadline,
} from '../src/index.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// Monday 26 Oct 2026, the day after Europe/Zagreb leaves CEST (+02:00) for CET (+01:00).
const MON = Date.UTC(2026, 9, 25, 23);
const weekdays = {
  mon: [['09:00', '17:00']],
  tue: [['09:00', '17:00']],
  wed: [['09:00', '17:00']],
  thu: [['09:00', '17:00']],
  fri: [['09:00', '17:00']],
} as const;
const zagreb = (day: number, hour: number) => MON + day * DAY + hour * HOUR;

describe('taskDeadline', () => {
  it('is the due instant for a timed due', () => {
    expect(taskDeadline({ dueMs: zagreb(4, 12), dueTimeZone: 'Europe/Zagreb' })).toBe(
      zagreb(4, 12),
    );
  });

  it("is the end of the due date for an all-day due, in the due's zone", () => {
    // Due Friday 30 Oct (stored as local midnight): anything up to Saturday 00:00 CET.
    expect(
      taskDeadline({ dueMs: zagreb(4, 0), dueTimeZone: 'Europe/Zagreb', dueAllDay: true }),
    ).toBe(zagreb(5, 0));
  });

  it('crosses a DST change: the end of Saturday 24 Oct is Sunday 00:00 CEST', () => {
    const saturday = Date.UTC(2026, 9, 23, 22); // 24 Oct 00:00 CEST
    expect(taskDeadline({ dueMs: saturday, dueTimeZone: 'Europe/Zagreb', dueAllDay: true })).toBe(
      Date.UTC(2026, 9, 24, 22),
    ); // 25 Oct 00:00 CEST: a 24-hour day
    const sunday = Date.UTC(2026, 9, 24, 22); // 25 Oct 00:00 CEST
    expect(taskDeadline({ dueMs: sunday, dueTimeZone: 'Europe/Zagreb', dueAllDay: true })).toBe(
      Date.UTC(2026, 9, 25, 23), // 26 Oct 00:00 CET: a 25-hour day
    );
  });

  it('is null for a task with no due', () => {
    expect(taskDeadline({ dueMs: null })).toBeNull();
  });

  it('refuses an all-day due with no zone', () => {
    expect(() => taskDeadline({ dueMs: zagreb(4, 0), dueAllDay: true })).toThrow(RangeError);
  });
});

describe('suggestTaskSlots', () => {
  const week = { rangeStart: MON, rangeEnd: MON + 7 * DAY };
  const busy = (id: string, day: number, from: number, to: number) => ({
    id,
    startMs: zagreb(day, from),
    endMs: zagreb(day, to),
    allDay: false,
    busyStatus: 'busy' as const,
  });

  it("offers Thursday afternoon for a task due Friday, and nothing after Friday (#465's check)", () => {
    // Monday to Wednesday are full; Thursday has a morning meeting; Friday's afternoon is free.
    const { free } = computeTrueFreeTime(
      [busy('m', 0, 9, 17), busy('t', 1, 9, 17), busy('w', 2, 9, 17), busy('th', 3, 9, 12)],
      week,
      { timeZone: 'Europe/Zagreb', workingHours: weekdays },
    );
    const slots = suggestTaskSlots(
      { dueMs: zagreb(4, 0), dueTimeZone: 'Europe/Zagreb', dueAllDay: true, durationMinutes: 120 },
      free,
      MON,
    );
    expect(slots).toEqual([
      { startMs: zagreb(3, 12), endMs: zagreb(3, 17) },
      { startMs: zagreb(4, 9), endMs: zagreb(4, 17) },
    ]);
  });

  it('stops at a timed due, and keeps only what still holds the task', () => {
    const { free } = computeTrueFreeTime([], week, {
      timeZone: 'Europe/Zagreb',
      workingHours: weekdays,
    });
    expect(
      suggestTaskSlots(
        { dueMs: zagreb(1, 9.5), dueTimeZone: 'Europe/Zagreb', durationMinutes: 60 },
        free,
        MON,
      ),
    ).toEqual([{ startMs: zagreb(0, 9), endMs: zagreb(0, 17) }]); // Tuesday's 09:00–09:30 is too short
  });

  it(`assumes ${DEFAULT_TASK_MINUTES} minutes when the task has no estimate`, () => {
    const free = [
      { startMs: zagreb(0, 9), endMs: zagreb(0, 9) + (DEFAULT_TASK_MINUTES * 60_000) / 2 },
      { startMs: zagreb(0, 10), endMs: zagreb(0, 10) + DEFAULT_TASK_MINUTES * 60_000 },
    ];
    expect(
      suggestTaskSlots({ dueMs: zagreb(1, 0), dueTimeZone: 'Europe/Zagreb' }, free, MON),
    ).toEqual([free[1]]);
  });

  it('starts from now, never in the past', () => {
    const free = [{ startMs: zagreb(0, 9), endMs: zagreb(0, 17) }];
    expect(
      suggestTaskSlots(
        { dueMs: zagreb(1, 0), dueTimeZone: 'Europe/Zagreb', durationMinutes: 60 },
        free,
        zagreb(0, 15),
      ),
    ).toEqual([{ startMs: zagreb(0, 15), endMs: zagreb(0, 17) }]);
  });

  it('gives nothing to a task with no due, or one already overdue', () => {
    const free = [{ startMs: zagreb(0, 9), endMs: zagreb(0, 17) }];
    expect(suggestTaskSlots({ dueMs: null }, free, MON)).toEqual([]);
    expect(
      suggestTaskSlots({ dueMs: zagreb(0, 8), dueTimeZone: 'Europe/Zagreb' }, free, zagreb(0, 9)),
    ).toEqual([]);
  });

  it('refuses an estimate that is not positive', () => {
    expect(() => suggestTaskSlots({ dueMs: zagreb(1, 0), durationMinutes: 0 }, [], MON)).toThrow(
      RangeError,
    );
  });
});
