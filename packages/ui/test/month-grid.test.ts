import { describe, expect, it } from 'vitest';
import { buildMonthGrid } from '../src/calendar/month-grid';
import type { GridEvent, MonthGrid } from '../src/calendar/month-grid';

const ZAGREB = 'Europe/Zagreb';

function event(
  partial: Partial<GridEvent> & Pick<GridEvent, 'id' | 'startMs' | 'endMs'>,
): GridEvent {
  return {
    title: partial.id,
    allDay: false,
    colour: '#000000',
    ...partial,
  };
}

function cell(grid: MonthGrid, key: string) {
  const found = grid.weeks.flat().find((day) => day.key === key);
  if (!found) throw new Error('No cell ' + key + ' in the grid');
  return found;
}

function keysFor(grid: MonthGrid, id: string): string[] {
  return grid.weeks
    .flat()
    .filter((day) => day.events.some((candidate) => candidate.id === id))
    .map((day) => day.key);
}

describe('buildMonthGrid — shape', () => {
  it('is always six rows of seven, so the grid never reflows between months (NFR-1)', () => {
    for (let month = 1; month <= 12; month += 1) {
      const grid = buildMonthGrid({ year: 2026, month, timeZone: ZAGREB });
      expect(grid.weeks).toHaveLength(6);
      for (const week of grid.weeks) expect(week).toHaveLength(7);
    }
  });

  it('starts on the configured first day of the week', () => {
    const monday = buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, weekStartsOn: 1 });
    // 1 Sep 2026 is a Tuesday, so a Monday-first grid leads with Mon 31 Aug.
    expect(monday.weeks[0]![0]!.key).toBe('2026-08-31');
    expect(monday.weeks[0]![0]!.weekday).toBe(1);

    const sunday = buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, weekStartsOn: 0 });
    expect(sunday.weeks[0]![0]!.key).toBe('2026-08-30');
    expect(sunday.weeks[0]![0]!.weekday).toBe(0);
  });

  it('marks leading and trailing days as outside the displayed month', () => {
    const grid = buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, weekStartsOn: 1 });
    expect(cell(grid, '2026-08-31').inDisplayedMonth).toBe(false);
    expect(cell(grid, '2026-09-01').inDisplayedMonth).toBe(true);
    expect(cell(grid, '2026-09-30').inDisplayedMonth).toBe(true);
    expect(cell(grid, '2026-10-01').inDisplayedMonth).toBe(false);
  });

  it('covers a leap February without gaps or duplicates', () => {
    const grid = buildMonthGrid({ year: 2028, month: 2, timeZone: ZAGREB, weekStartsOn: 1 });
    const inMonth = grid.weeks.flat().filter((day) => day.inDisplayedMonth);
    expect(inMonth).toHaveLength(29);
    expect(new Set(grid.weeks.flat().map((day) => day.key)).size).toBe(42);
  });
});

describe('buildMonthGrid — placing events on local days', () => {
  it('puts an all-day event on exactly the local day it covers', () => {
    // 1 Nov 2026 in Europe/Zagreb is CET (+1): the local day runs 31 Oct 23:00Z → 1 Nov 23:00Z.
    // Bucketing by UTC fields would file this under 31 October — the wrong-day bug.
    const holiday = event({
      id: 'holiday',
      startMs: Date.parse('2026-10-31T23:00:00.000Z'),
      endMs: Date.parse('2026-11-01T23:00:00.000Z'),
      allDay: true,
    });
    const grid = buildMonthGrid({
      year: 2026,
      month: 11,
      timeZone: ZAGREB,
      events: [holiday],
      weekStartsOn: 1,
    });
    expect(keysFor(grid, 'holiday')).toEqual(['2026-11-01']);
  });

  it('keeps an event that crosses a DST change on its single local day', () => {
    // Clocks go back at 03:00 local on 2026-10-25. 01:00 CEST → 04:00 CET: three wall-clock
    // hours, four real ones. Both ends are 25 October locally, even though it starts on the
    // 24th in UTC.
    const deploy = event({
      id: 'deploy',
      startMs: Date.parse('2026-10-24T23:00:00.000Z'),
      endMs: Date.parse('2026-10-25T03:00:00.000Z'),
    });
    const grid = buildMonthGrid({
      year: 2026,
      month: 10,
      timeZone: ZAGREB,
      events: [deploy],
      weekStartsOn: 1,
    });
    expect(keysFor(grid, 'deploy')).toEqual(['2026-10-25']);
  });

  it('places an event on the viewer time zone day, not the authoring one', () => {
    const lateCall = event({
      id: 'late-call',
      startMs: Date.parse('2026-09-15T23:30:00.000Z'),
      endMs: Date.parse('2026-09-16T00:30:00.000Z'),
    });

    const zagreb = buildMonthGrid({
      year: 2026,
      month: 9,
      timeZone: ZAGREB,
      events: [lateCall],
      weekStartsOn: 1,
    });
    // 01:30–02:30 on the 16th in Zagreb.
    expect(keysFor(zagreb, 'late-call')).toEqual(['2026-09-16']);

    const newYork = buildMonthGrid({
      year: 2026,
      month: 9,
      timeZone: 'America/New_York',
      events: [lateCall],
      weekStartsOn: 1,
    });
    // 19:30–20:30 on the 15th in New York.
    expect(keysFor(newYork, 'late-call')).toEqual(['2026-09-15']);
  });

  it('repeats a multi-day event on every local day it touches', () => {
    const trip = event({
      id: 'trip',
      startMs: Date.parse('2026-09-10T16:00:00.000Z'),
      endMs: Date.parse('2026-09-13T08:00:00.000Z'),
    });
    const grid = buildMonthGrid({
      year: 2026,
      month: 9,
      timeZone: ZAGREB,
      events: [trip],
      weekStartsOn: 1,
    });
    expect(keysFor(grid, 'trip')).toEqual(['2026-09-10', '2026-09-11', '2026-09-12', '2026-09-13']);
  });

  it('treats the end instant as exclusive, but never drops a zero-length event', () => {
    const midnight = event({
      id: 'midnight',
      // Ends at exactly 00:00 local on the 11th, so it belongs to the 10th only.
      startMs: Date.parse('2026-09-10T21:00:00.000Z'),
      endMs: Date.parse('2026-09-10T22:00:00.000Z'),
    });
    const instant = event({
      id: 'instant',
      startMs: Date.parse('2026-09-12T10:00:00.000Z'),
      endMs: Date.parse('2026-09-12T10:00:00.000Z'),
    });
    const grid = buildMonthGrid({
      year: 2026,
      month: 9,
      timeZone: ZAGREB,
      events: [midnight, instant],
      weekStartsOn: 1,
    });
    expect(keysFor(grid, 'midnight')).toEqual(['2026-09-10']);
    expect(keysFor(grid, 'instant')).toEqual(['2026-09-12']);
  });

  it('ignores events that fall entirely outside the grid', () => {
    const far = event({
      id: 'far',
      startMs: Date.parse('2027-01-01T10:00:00.000Z'),
      endMs: Date.parse('2027-01-01T11:00:00.000Z'),
    });
    const grid = buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, events: [far] });
    expect(grid.weeks.flat().every((day) => day.events.length === 0)).toBe(true);
  });
});

describe('buildMonthGrid — ordering and density', () => {
  it('orders all-day events first, then by start instant', () => {
    const events = [
      event({
        id: 'late',
        startMs: Date.parse('2026-09-10T15:00:00.000Z'),
        endMs: Date.parse('2026-09-10T16:00:00.000Z'),
      }),
      event({
        id: 'early',
        startMs: Date.parse('2026-09-10T06:00:00.000Z'),
        endMs: Date.parse('2026-09-10T07:00:00.000Z'),
      }),
      event({
        id: 'all-day',
        startMs: Date.parse('2026-09-09T22:00:00.000Z'),
        endMs: Date.parse('2026-09-10T22:00:00.000Z'),
        allDay: true,
      }),
    ];
    const grid = buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, events });
    expect(cell(grid, '2026-09-10').events.map((entry) => entry.id)).toEqual([
      'all-day',
      'early',
      'late',
    ]);
  });

  it('holds a 40-event day without truncating — the view decides what to show', () => {
    const dense = Array.from({ length: 40 }, (_, index) =>
      event({
        id: 'dense-' + index,
        startMs: Date.parse('2026-09-17T06:00:00.000Z') + index * 900_000,
        endMs: Date.parse('2026-09-17T06:15:00.000Z') + index * 900_000,
      }),
    );
    const grid = buildMonthGrid({ year: 2026, month: 9, timeZone: ZAGREB, events: dense });
    expect(cell(grid, '2026-09-17').events).toHaveLength(40);
    expect(cell(grid, '2026-09-18').events).toHaveLength(0);
  });
});
