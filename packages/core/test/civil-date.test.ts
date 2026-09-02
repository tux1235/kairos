import { describe, expect, it } from 'vitest';
import { civilAt, civilDayNumber, civilKey, localDayNumber } from '../src/index.js';

describe('civilKey', () => {
  it('formats as YYYY-MM-DD, zero-padded', () => {
    expect(civilKey(2026, 3, 7)).toBe('2026-03-07');
  });

  it('pads a single-digit year (mostly for arithmetic that wanders near year 0)', () => {
    expect(civilKey(7, 1, 1)).toBe('0007-01-01');
  });
});

describe('civilDayNumber / civilAt', () => {
  it('round-trips a civil date through its day number', () => {
    const dayNumber = civilDayNumber(2026, 3, 7);
    expect(civilAt(dayNumber)).toEqual({ year: 2026, month: 3, day: 7, weekday: 6 }); // Saturday
  });

  it('day 0 is the epoch, 1970-01-01, a Thursday', () => {
    expect(civilDayNumber(1970, 1, 1)).toBe(0);
    expect(civilAt(0)).toEqual({ year: 1970, month: 1, day: 1, weekday: 4 });
  });

  it('steps across a month boundary', () => {
    const dayNumber = civilDayNumber(2026, 1, 31);
    expect(civilAt(dayNumber + 1)).toEqual({ year: 2026, month: 2, day: 1, weekday: 0 });
  });

  it('steps across a leap-year February', () => {
    const dayNumber = civilDayNumber(2028, 2, 28);
    expect(civilAt(dayNumber + 1)).toEqual({ year: 2028, month: 2, day: 29, weekday: 2 });
  });

  it('is monotonic: consecutive day numbers are consecutive civil dates', () => {
    const a = civilAt(civilDayNumber(2026, 12, 31));
    const b = civilAt(civilDayNumber(2026, 12, 31) + 1);
    expect(a).toEqual({ year: 2026, month: 12, day: 31, weekday: 4 });
    expect(b).toEqual({ year: 2027, month: 1, day: 1, weekday: 5 });
  });
});

describe('localDayNumber', () => {
  it('reads the civil day an instant falls on in a given zone', () => {
    const instant = Date.UTC(2026, 2, 7, 12, 0, 0); // 2026-03-07T12:00:00Z
    expect(localDayNumber(instant, 'UTC')).toBe(civilDayNumber(2026, 3, 7));
  });

  it('crosses a date line the other way in a zone west of UTC', () => {
    // 2026-03-07T02:00:00Z is still 2026-03-06 evening in America/New_York (UTC-5).
    const instant = Date.UTC(2026, 2, 7, 2, 0, 0);
    expect(localDayNumber(instant, 'America/New_York')).toBe(civilDayNumber(2026, 3, 6));
  });

  it('crosses a date line the other way in a zone east of UTC', () => {
    // 2026-03-07T23:30:00Z is already 2026-03-08 00:30 in Europe/Zagreb (UTC+1, before DST).
    const instant = Date.UTC(2026, 2, 7, 23, 30, 0);
    expect(localDayNumber(instant, 'Europe/Zagreb')).toBe(civilDayNumber(2026, 3, 8));
  });

  it('reports the same civil day either side of a DST spring-forward, in the zone that had it', () => {
    // Europe/Zagreb springs forward at 2026-03-29T02:00 local (01:00Z), so 00:30Z and 03:30Z
    // that day are both still 2026-03-29 local, despite the missing hour between them.
    const beforeGap = Date.UTC(2026, 2, 29, 0, 30, 0);
    const afterGap = Date.UTC(2026, 2, 29, 3, 30, 0);
    expect(localDayNumber(beforeGap, 'Europe/Zagreb')).toBe(civilDayNumber(2026, 3, 29));
    expect(localDayNumber(afterGap, 'Europe/Zagreb')).toBe(civilDayNumber(2026, 3, 29));
  });
});
