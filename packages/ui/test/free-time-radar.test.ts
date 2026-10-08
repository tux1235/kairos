/**
 * The board's free-time layer and radar words (D-4, D-5, #471), as pure view logic: where a
 * piece of time that isn't free lands on a column, and what the settings and an alert read as.
 */
import { describe, expect, it } from 'vitest';
import {
  buildTimeGrid,
  describeFreeTime,
  describeRadarItem,
  notFreeInColumn,
  posterTitleFit,
  radarFixLabel,
  travelWarning,
} from '../src';
import type { NotFreeTime, RadarItem } from '../src';

const ZAGREB = 'Europe/Zagreb';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Sunday 25 October 2026 in Zagreb: the clocks go back, so the day is 25 hours long. */
const FALL_BACK = '2026-10-25';
const MIDNIGHT = Date.UTC(2026, 9, 24, 22);

describe('time that isn’t free, on a column', () => {
  const [column] = buildTimeGrid({ start: FALL_BACK, dayCount: 1, timeZone: ZAGREB }).columns;
  const piece = (startMs: number, endMs: number): NotFreeTime => ({
    startMs,
    endMs,
    reason: 'outside_hours',
    label: 'Outside hours',
  });

  it('measures in real minutes from the column’s midnight, across the extra hour', () => {
    // 09:00 on the fall-back day is ten real hours after midnight.
    const [placed] = notFreeInColumn(column!, [piece(MIDNIGHT, MIDNIGHT + 10 * HOUR)]);

    expect(placed).toMatchObject({ startMinute: 0, endMinute: 600, fromDayStart: true });
  });

  it('clips a piece to the day, and leaves out one on another day', () => {
    const placed = notFreeInColumn(column!, [
      piece(MIDNIGHT - HOUR, MIDNIGHT + HOUR),
      piece(MIDNIGHT + 30 * HOUR, MIDNIGHT + 31 * HOUR),
    ]);

    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ startMinute: 0, endMinute: 60 });
    expect(column!.lengthMinutes).toBe(1500);
  });
});

describe('the free-time setting, read back', () => {
  it('says each of the three, none as none', () => {
    expect(describeFreeTime({ bufferMinutes: 0, travelMinutes: 30, recovery: null })).toBe(
      '30 min travel · no buffer · no rest',
    );
    expect(
      describeFreeTime({
        bufferMinutes: 10,
        travelMinutes: 0,
        recovery: { afterBusyMinutes: 180, restMinutes: 30 },
      }),
    ).toBe('no travel · 10 min buffer · 30 min rest after 3 h');
  });
});

describe('a radar alert, in words', () => {
  const trip: RadarItem = {
    id: 'tight_travel:a|b',
    kind: 'tight_travel',
    atMs: MIDNIGHT + 12 * HOUR,
    events: [
      { id: 'a', title: 'Standup', startMs: MIDNIGHT + 11 * HOUR, endMs: MIDNIGHT + 12 * HOUR },
      { id: 'b', title: 'Client', startMs: MIDNIGHT + 12 * HOUR, endMs: MIDNIGHT + 13 * HOUR },
    ],
    gapMinutes: 0,
    travelMinutes: 30,
    fixes: [{ kind: 'move', eventId: 'b', title: 'Client' }],
    note: null,
  };

  it('says a trip with no gap at all is straight after', () => {
    expect(describeRadarItem(trip, { timeZone: ZAGREB, locale: 'en-GB' })).toEqual({
      when: 'Sun 25 Oct · 11:00',
      headline: 'No time to get to Client',
      detail: 'Straight after Standup, and the trip takes 30 min.',
    });
  });

  it('names a fix by the event it changes, and the board’s block by what it needs', () => {
    expect(radarFixLabel(trip.fixes[0]!)).toBe('Move Client');
    expect(travelWarning(trip)).toBe('No time to get here, 30 min needed');
    expect(travelWarning({ ...trip, gapMinutes: 10 })).toBe('10 min to get here, 30 needed');
  });
});

describe('the poster’s weekday beside a third control (#471)', () => {
  it('sets the long name when it fits, then the short one, then the short one smaller', () => {
    expect(posterTitleFit(97, 45, 110)).toEqual({ short: false, scale: 1 });
    expect(posterTitleFit(97, 45, 81)).toEqual({ short: true, scale: 1 });
    expect(posterTitleFit(97, 45, 41).scale).toBeCloseTo(41 / 45);
    // Never below 20dp, where the face changes to a wider cut.
    expect(posterTitleFit(97, 45, 10).scale).toBeCloseTo(20 / 22);
  });

  it('sets the long name whole before anything is measured', () => {
    expect(posterTitleFit(0, 0, 0)).toEqual({ short: false, scale: 1 });
  });
});
