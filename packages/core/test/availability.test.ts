import { describe, expect, it } from 'vitest';
import { computeBusyIntervals, computeFreeIntervals, detectConflicts } from '../src/index.js';
import type { BusyEvent } from '../src/index.js';

function event(
  id: string,
  startMs: number,
  endMs: number,
  allDay = false,
  // ADR-008: a new all-day event defaults to free; a timed one stays busy.
  busyStatus: BusyEvent['busyStatus'] = allDay ? 'free' : 'busy',
): BusyEvent {
  return { id, startMs, endMs, allDay, busyStatus };
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('detectConflicts', () => {
  it('flags two timed events whose intervals overlap', () => {
    const a = event('a', 0, 2 * HOUR);
    const b = event('b', HOUR, 3 * HOUR);
    expect(detectConflicts([a, b])).toEqual([
      { eventA: 'a', eventB: 'b', overlap: { startMs: HOUR, endMs: 2 * HOUR } },
    ]);
  });

  it('does not flag events that only touch — a 09:00-10:00 and a 10:00-11:00 meeting coexist', () => {
    const a = event('a', 0, HOUR);
    const b = event('b', HOUR, 2 * HOUR);
    expect(detectConflicts([a, b])).toEqual([]);
  });

  it('does not flag disjoint events', () => {
    const a = event('a', 0, HOUR);
    const b = event('b', 5 * HOUR, 6 * HOUR);
    expect(detectConflicts([a, b])).toEqual([]);
  });

  it('never flags a zero-length event — an empty interval overlaps nothing', () => {
    const a = event('a', HOUR, HOUR);
    const b = event('b', 0, 2 * HOUR);
    expect(detectConflicts([a, b])).toEqual([]);
  });

  it('excludes all-day events entirely, even against an overlapping timed event', () => {
    const allDay = event('a', 0, DAY, true);
    const timed = event('b', HOUR, 2 * HOUR);
    expect(detectConflicts([allDay, timed])).toEqual([]);
  });

  it('excludes a pair of overlapping all-day events too — no default for what that means yet', () => {
    const a = event('a', 0, DAY, true);
    const b = event('b', 0, DAY, true);
    expect(detectConflicts([a, b])).toEqual([]);
  });

  it('ADR-008: still excludes all-day events even when busy_status is busy — only free/busy reads it', () => {
    const allDay = event('a', 0, DAY, true, 'busy');
    const timed = event('b', HOUR, 2 * HOUR);
    expect(detectConflicts([allDay, timed])).toEqual([]);
  });

  it('reports every overlapping pair among three mutually-overlapping events', () => {
    const a = event('a', 0, 3 * HOUR);
    const b = event('b', HOUR, 4 * HOUR);
    const c = event('c', 2 * HOUR, 5 * HOUR);
    expect(detectConflicts([a, b, c])).toEqual([
      { eventA: 'a', eventB: 'b', overlap: { startMs: HOUR, endMs: 3 * HOUR } },
      { eventA: 'a', eventB: 'c', overlap: { startMs: 2 * HOUR, endMs: 3 * HOUR } },
      { eventA: 'b', eventB: 'c', overlap: { startMs: 2 * HOUR, endMs: 4 * HOUR } },
    ]);
  });

  it("orders results by overlap start, then by the pair's ids — deterministic regardless of input order", () => {
    const late = event('z', 5 * HOUR, 7 * HOUR);
    const lateOverlap = event('y', 6 * HOUR, 8 * HOUR);
    const early = event('a', 0, 2 * HOUR);
    const earlyOverlap = event('b', HOUR, 3 * HOUR);
    const result = detectConflicts([late, lateOverlap, early, earlyOverlap]);
    expect(result.map((c) => `${c.eventA}-${c.eventB}`)).toEqual(['a-b', 'y-z']);
  });

  it('breaks a tie on overlap start and eventA by eventB, ordering a-b before a-c', () => {
    const a = event('a', 0, 10 * HOUR);
    const b = event('b', 2 * HOUR, 4 * HOUR);
    const c = event('c', 2 * HOUR, 5 * HOUR);
    const result = detectConflicts([a, c, b]);
    expect(result.map((conflict) => `${conflict.eventA}-${conflict.eventB}`)).toEqual([
      'a-b',
      'a-c',
      'b-c',
    ]);
  });

  it('rejects an event whose end precedes its start — fail loudly rather than silently ignore it', () => {
    expect(() => detectConflicts([event('a', HOUR, 0)])).toThrow(RangeError);
  });
});

describe('computeBusyIntervals', () => {
  const range = { rangeStart: 0, rangeEnd: DAY };

  it('merges two overlapping timed events into one busy block', () => {
    const a = event('a', 0, 2 * HOUR);
    const b = event('b', HOUR, 3 * HOUR);
    expect(computeBusyIntervals([a, b], range)).toEqual([{ startMs: 0, endMs: 3 * HOUR }]);
  });

  it('merges two touching events into one block — a gap-free busy run has no seam', () => {
    const a = event('a', 0, HOUR);
    const b = event('b', HOUR, 2 * HOUR);
    expect(computeBusyIntervals([a, b], range)).toEqual([{ startMs: 0, endMs: 2 * HOUR }]);
  });

  it('keeps disjoint events as separate blocks, sorted', () => {
    const a = event('a', 5 * HOUR, 6 * HOUR);
    const b = event('b', 0, HOUR);
    expect(computeBusyIntervals([a, b], range)).toEqual([
      { startMs: 0, endMs: HOUR },
      { startMs: 5 * HOUR, endMs: 6 * HOUR },
    ]);
  });

  it('ADR-008: a new (free) all-day event is excluded, matching Google/Apple defaults', () => {
    const allDay = event('a', 0, DAY, true);
    expect(allDay.busyStatus).toBe('free');
    expect(computeBusyIntervals([allDay], range)).toEqual([]);
  });

  it('ADR-008: an all-day event marked busy blocks its whole span', () => {
    const allDay = event('a', 0, DAY, true, 'busy');
    expect(computeBusyIntervals([allDay], range)).toEqual([{ startMs: 0, endMs: DAY }]);
  });

  it('ADR-008: a busy all-day event merges with an overlapping timed busy block', () => {
    const allDay = event('a', 0, DAY, true, 'busy');
    const timed = event('b', 10 * HOUR, 12 * HOUR);
    expect(computeBusyIntervals([allDay, timed], range)).toEqual([{ startMs: 0, endMs: DAY }]);
  });

  it('ADR-008: a timed event marked free does not block free/busy, unlike before', () => {
    const a = event('a', 0, HOUR, false, 'free');
    expect(computeBusyIntervals([a], range)).toEqual([]);
  });

  it('ADR-008: a timed event marked tentative does not block free/busy', () => {
    const a = event('a', 0, HOUR, false, 'tentative');
    expect(computeBusyIntervals([a], range)).toEqual([]);
  });

  it('clips a block that only partly falls inside the queried range', () => {
    const a = event('a', -HOUR, HOUR);
    expect(computeBusyIntervals([a], range)).toEqual([{ startMs: 0, endMs: HOUR }]);
  });

  it('drops a block entirely outside the queried range', () => {
    const a = event('a', 2 * DAY, 3 * DAY);
    expect(computeBusyIntervals([a], range)).toEqual([]);
  });

  it('rejects a query range that is not positive-length', () => {
    const a = event('a', 0, HOUR);
    expect(() => computeBusyIntervals([a], { rangeStart: DAY, rangeEnd: 0 })).toThrow(RangeError);
  });
});

describe('computeFreeIntervals', () => {
  const range = { rangeStart: 0, rangeEnd: DAY };

  it('is the whole range when nothing is busy', () => {
    expect(computeFreeIntervals([], range)).toEqual([{ startMs: 0, endMs: DAY }]);
  });

  it('is empty when a single busy block spans the whole range', () => {
    expect(computeFreeIntervals([{ startMs: 0, endMs: DAY }], range)).toEqual([]);
  });

  it('splits around a busy block in the middle of the range', () => {
    const busy = [{ startMs: 10 * HOUR, endMs: 12 * HOUR }];
    expect(computeFreeIntervals(busy, range)).toEqual([
      { startMs: 0, endMs: 10 * HOUR },
      { startMs: 12 * HOUR, endMs: DAY },
    ]);
  });

  it('leaves no gap either side of two adjacent busy blocks touching both ends of the range', () => {
    const busy = [
      { startMs: 0, endMs: 10 * HOUR },
      { startMs: 10 * HOUR, endMs: DAY },
    ];
    expect(computeFreeIntervals(busy, range)).toEqual([]);
  });

  it('rejects a query range that is not positive-length', () => {
    expect(() => computeFreeIntervals([], { rangeStart: DAY, rangeEnd: 0 })).toThrow(RangeError);
  });
});
