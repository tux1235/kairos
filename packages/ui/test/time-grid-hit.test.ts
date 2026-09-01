/**
 * The 18dp problem, and the ambiguity solving it creates.
 *
 * At 72dp per hour a quarter-hour block is 18dp against a 44dp minimum target, so the target
 * cannot be the block. These tests hold the three things that follow: every block is reachable,
 * a touch in one lane never reaches another lane's event, and consecutive short blocks report
 * *both* candidates rather than silently picking one.
 */
import { describe, expect, it } from 'vitest';
import { buildTimeGrid } from '../src/calendar/time-grid';
import { clampToColumn, hitTest, slotStartMinute, touchBand } from '../src/calendar/time-grid-hit';
import type { GridEvent } from '../src/calendar/month-grid';

const ZAGREB = 'Europe/Zagreb';
/** The view's own numbers: 72dp per hour, a 44dp target, a 15dp minimum block. */
const MINUTE_HEIGHT = 72 / 60;
const OPTIONS = { minBlockMinutes: 15, minTouchMinutes: 44 / MINUTE_HEIGHT };

/** `2026-09-10T<hh:mm>` local Zagreb (CEST, +2) as a UTC instant. */
function at(hour: number, minute = 0): number {
  return Date.UTC(2026, 8, 10, hour - 2, minute);
}

function event(id: string, from: number, to: number): GridEvent {
  return { id, title: id, startMs: from, endMs: to, allDay: false, colour: '#3B82F6' };
}

function columnWith(...events: GridEvent[]) {
  const grid = buildTimeGrid({ start: '2026-09-10', dayCount: 1, timeZone: ZAGREB, events });
  return grid.columns[0]!;
}

describe('the touch band', () => {
  it('is at least the minimum target, however short the event', () => {
    const column = columnWith(event('quarter', at(15), at(15, 15)));
    const band = touchBand(column.timed[0]!, OPTIONS);

    expect(band.to - band.from).toBeCloseTo(OPTIONS.minTouchMinutes, 5);
    // 44dp of band for 15 minutes of event: the block is not lying about its own duration.
    expect(band.to - band.from).toBeGreaterThan(15);
  });

  it('centres on the drawn box, not on the interval, when the block hits its floor', () => {
    // Five minutes is drawn at the 15-minute minimum, so its box extends past its own end.
    // Centring on the interval would aim the band above the thing the user can actually see.
    const column = columnWith(event('brief', at(15), at(15, 5)));
    const band = touchBand(column.timed[0]!, OPTIONS);

    expect(band.centre).toBeCloseTo(15 * 60 + 7.5, 5);
  });

  it('leaves a long event its own height, and does not shrink it to the minimum', () => {
    const column = columnWith(event('long', at(9), at(12)));
    const band = touchBand(column.timed[0]!, OPTIONS);

    expect(band.to - band.from).toBe(180);
  });
});

describe('hit testing', () => {
  it('finds nothing on open grid, which is how a new event begins', () => {
    const column = columnWith(event('morning', at(9), at(10)));

    expect(hitTest(column, 15 * 60, 0.5, OPTIONS)).toEqual([]);
  });

  it('reaches a quarter-hour block from outside its drawn 18dp', () => {
    const column = columnWith(event('standup', at(9), at(9, 15)));
    // 20 minutes past nine is below the block's own end and would miss it entirely if the
    // drawn box were the target.
    const hits = hitTest(column, 9 * 60 + 20, 0.5, OPTIONS);

    expect(hits.map((hit) => hit.event.id)).toEqual(['standup']);
  });

  it('reports both candidates when consecutive quarter-hours overlap, nearest first', () => {
    const column = columnWith(
      event('standup', at(9), at(9, 15)),
      event('review', at(9, 15), at(9, 30)),
    );
    // Nearer the second block's centre than the first's.
    const hits = hitTest(column, 9 * 60 + 20, 0.5, OPTIONS);

    expect(hits.map((hit) => hit.event.id)).toEqual(['review', 'standup']);
  });

  it('keeps a touch inside its own lane, so overlapping events are not ambiguous everywhere', () => {
    // These two genuinely overlap in time, so the grid draws them side by side.
    const column = columnWith(event('left', at(9), at(10)), event('right', at(9), at(10)));
    expect(column.timed[0]!.columnCount).toBe(2);

    expect(hitTest(column, 9 * 60 + 30, 0.25, OPTIONS).map((hit) => hit.event.id)).toEqual([
      'left',
    ]);
    expect(hitTest(column, 9 * 60 + 30, 0.75, OPTIONS).map((hit) => hit.event.id)).toEqual([
      'right',
    ]);
  });

  it('gives a lane boundary to exactly one lane, and the last lane its right edge', () => {
    const column = columnWith(event('left', at(9), at(10)), event('right', at(9), at(10)));

    expect(hitTest(column, 9 * 60 + 30, 0.5, OPTIONS).map((hit) => hit.event.id)).toEqual([
      'right',
    ]);
    expect(hitTest(column, 9 * 60 + 30, 1, OPTIONS).map((hit) => hit.event.id)).toEqual(['right']);
  });

  it('reaches every slot of a forty-appointment day', () => {
    // The density case from the fixture: back-to-back quarter-hours from 09:00. Every one of
    // them has to be selectable, which is the whole reason the band exists.
    const slots = Array.from({ length: 40 }, (_, index) =>
      event(`slot-${index}`, at(9) + index * 900_000, at(9) + (index + 1) * 900_000),
    );
    const column = columnWith(...slots);

    for (let index = 0; index < slots.length; index += 1) {
      const middle = 9 * 60 + index * 15 + 7.5;
      const hits = hitTest(column, middle, 0.5, OPTIONS);
      expect(hits[0]?.event.id, `slot ${index}`).toBe(`slot-${index}`);
    }
  });
});

describe('the slot a new event starts in', () => {
  it('snaps down to the quarter-hour, so it never starts before the finger', () => {
    expect(slotStartMinute(9 * 60 + 14, 15)).toBe(9 * 60);
    expect(slotStartMinute(9 * 60 + 15, 15)).toBe(9 * 60 + 15);
  });

  it('cannot start past the end of a short DST day', () => {
    // 29 March 2026 springs forward in Zagreb: 1380 minutes, not 1440.
    const grid = buildTimeGrid({
      start: '2026-03-29',
      dayCount: 1,
      timeZone: ZAGREB,
      events: [],
    });
    const column = grid.columns[0]!;
    expect(column.lengthMinutes).toBe(1380);

    expect(clampToColumn(column, 1439, 15)).toBe(1365);
    expect(clampToColumn(column, -5, 15)).toBe(0);
  });
});
