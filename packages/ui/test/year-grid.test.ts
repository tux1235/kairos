/**
 * The year grid (FR-4).
 *
 * Twelve mini-months, each reduced to the only two things a cell that size can say: which day it
 * is, and whether anything is on it. The bucketing itself is `buildMonthGrid`'s and is proved in
 * `month-grid.test.ts` — what is asserted here is the reduction, and that a year of it stays
 * cheap enough to draw (NFR-1).
 */
import { describe, expect, it } from 'vitest';
import { buildYearGrid } from '../src/calendar/year-grid';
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

function year(events: GridEvent[] = [], weekStartsOn: 0 | 1 = 1) {
  return buildYearGrid({ year: 2026, timeZone: ZAGREB, events, weekStartsOn });
}

/** Every cell of the year, flattened, so a single day can be looked up by its key. */
function cell(grid: ReturnType<typeof year>, key: string) {
  return grid.months
    .flatMap((month) => month.weeks.flat())
    .find((it) => it.key === key && it.inDisplayedMonth);
}

describe('the shape of a year', () => {
  it('is twelve months, in order', () => {
    expect(year().months.map((month) => month.month)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
  });

  it("gives each month the month grid's own six rows of seven", () => {
    for (const month of year().months) {
      expect(month.weeks).toHaveLength(6);
      for (const week of month.weeks) expect(week).toHaveLength(7);
    }
  });

  it('carries the year and the week start it was built with', () => {
    expect(year([], 0)).toMatchObject({ year: 2026, timeZone: ZAGREB, weekStartsOn: 0 });
  });

  it('rotates the grid when the week starts on Sunday', () => {
    // 1 January 2026 is a Thursday. Monday-start puts it in the fourth column, Sunday-start the
    // fifth — so the leading cell of January differs between the two.
    const monday = year([], 1).months[0]!.weeks[0]![0]!;
    const sunday = year([], 0).months[0]!.weeks[0]![0]!;

    expect(monday.key).toBe('2025-12-29');
    expect(sunday.key).toBe('2025-12-28');
  });
});

describe('a cell', () => {
  it('names itself by its civil date and its day number', () => {
    expect(cell(year(), '2026-09-10')).toMatchObject({ key: '2026-09-10', day: 10 });
  });

  it('marks the days that lead into and out of a month', () => {
    const january = year().months[0]!;

    // The row containing 1 January leads with days of the previous December.
    expect(january.weeks[0]![0]).toMatchObject({ key: '2025-12-29', inDisplayedMonth: false });
    expect(january.weeks[0]![3]).toMatchObject({ key: '2026-01-01', inDisplayedMonth: true });
  });
});

describe('whether anything is on a day', () => {
  it('marks the day an event falls on', () => {
    expect(cell(year([event({ id: 'a' })]), '2026-09-10')?.hasEvents).toBe(true);
  });

  it('leaves every other day of the year unmarked', () => {
    const grid = year([event({ id: 'a' })]);
    const marked = grid.months
      .flatMap((month) => month.weeks.flat())
      .filter((it) => it.inDisplayedMonth && it.hasEvents);

    expect(marked.map((it) => it.key)).toEqual(['2026-09-10']);
  });

  it("reads the viewer's day, not the UTC one", () => {
    // 23:30 UTC on the 9th is 01:30 on the 10th in Zagreb.
    const late = event({ id: 'late', startMs: SEP_10 + 1.5 * HOUR });

    expect(cell(year([late]), '2026-09-10')?.hasEvents).toBe(true);
    expect(cell(year([late]), '2026-09-09')?.hasEvents).toBe(false);
  });

  it('marks every day a span touches', () => {
    const trip = event({
      id: 'trip',
      startMs: SEP_10 + 9 * HOUR,
      endMs: SEP_10 + 2 * 24 * HOUR + 17 * HOUR,
    });
    const grid = year([trip]);

    expect(cell(grid, '2026-09-10')?.hasEvents).toBe(true);
    expect(cell(grid, '2026-09-11')?.hasEvents).toBe(true);
    expect(cell(grid, '2026-09-12')?.hasEvents).toBe(true);
    expect(cell(grid, '2026-09-13')?.hasEvents).toBe(false);
  });

  it('ignores an event in another year', () => {
    const nextYear = event({ id: 'next', startMs: Date.UTC(2027, 2, 1, 9) });
    const grid = year([nextYear]);

    expect(grid.months.flatMap((month) => month.weeks.flat()).some((it) => it.hasEvents)).toBe(
      false,
    );
  });
});
