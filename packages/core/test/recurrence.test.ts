import { describe, expect, it } from 'vitest';
import {
  RRuleParseError,
  UnboundedRecurrenceError,
  UnsupportedRRuleError,
  expandRecurrence,
  parseRRule,
} from '../src/index.js';
import type { ZonedFields } from '../src/index.js';

const dtstart: ZonedFields = { year: 2026, month: 1, day: 5, hour: 9, minute: 0, second: 0 }; // a Monday

function toDates(instants: number[]): string[] {
  return instants.map((ms) => new Date(ms).toISOString());
}

describe('parseRRule', () => {
  it('parses the minimal FREQ-only rule with defaults', () => {
    expect(parseRRule('FREQ=DAILY')).toEqual({
      freq: 'DAILY',
      interval: 1,
      wkst: 1, // MO
    });
  });

  it('parses INTERVAL, COUNT', () => {
    expect(parseRRule('FREQ=WEEKLY;INTERVAL=2;COUNT=5')).toEqual({
      freq: 'WEEKLY',
      interval: 2,
      count: 5,
      wkst: 1,
    });
  });

  it('parses UNTIL as a UTC date-time', () => {
    const rule = parseRRule('FREQ=DAILY;UNTIL=20260301T000000Z');
    expect(rule.until).toEqual({
      kind: 'datetime',
      year: 2026,
      month: 3,
      day: 1,
      instantMs: Date.parse('2026-03-01T00:00:00.000Z'),
    });
  });

  it('parses UNTIL as a floating date', () => {
    const rule = parseRRule('FREQ=DAILY;UNTIL=20260301');
    expect(rule.until).toEqual({ kind: 'date', year: 2026, month: 3, day: 1 });
  });

  it('rejects COUNT and UNTIL together (RFC 5545 §3.3.10)', () => {
    expect(() => parseRRule('FREQ=DAILY;COUNT=5;UNTIL=20260301')).toThrow(RRuleParseError);
  });

  it('parses BYDAY with and without an ordinal', () => {
    expect(parseRRule('FREQ=MONTHLY;BYDAY=MO,2FR,-1SU').byDay).toEqual([
      { ordinal: null, weekday: 1 },
      { ordinal: 2, weekday: 5 },
      { ordinal: -1, weekday: 0 },
    ]);
  });

  it('parses BYMONTHDAY including negative (from-end) values', () => {
    expect(parseRRule('FREQ=MONTHLY;BYMONTHDAY=1,-1').byMonthDay).toEqual([1, -1]);
  });

  it('parses BYMONTH', () => {
    expect(parseRRule('FREQ=YEARLY;BYMONTH=3,6,9').byMonth).toEqual([3, 6, 9]);
  });

  it('parses WKST', () => {
    expect(parseRRule('FREQ=WEEKLY;WKST=SU').wkst).toBe(0);
  });

  it('rejects a missing FREQ', () => {
    expect(() => parseRRule('INTERVAL=2')).toThrow(RRuleParseError);
  });

  it('rejects an unsupported FREQ (SECONDLY/MINUTELY/HOURLY are out of scope)', () => {
    expect(() => parseRRule('FREQ=HOURLY')).toThrow(UnsupportedRRuleError);
  });

  it('rejects an unsupported BY* part rather than silently ignoring it', () => {
    expect(() => parseRRule('FREQ=MONTHLY;BYSETPOS=1;BYDAY=MO')).toThrow(UnsupportedRRuleError);
  });

  it('rejects YEARLY BYDAY without BYMONTH — year-wide day rules are not supported', () => {
    expect(() => parseRRule('FREQ=YEARLY;BYDAY=20MO')).toThrow(UnsupportedRRuleError);
  });

  it('rejects YEARLY BYMONTHDAY without BYMONTH for the same reason', () => {
    expect(() => parseRRule('FREQ=YEARLY;BYMONTHDAY=15')).toThrow(UnsupportedRRuleError);
  });

  it('accepts YEARLY BYDAY when BYMONTH scopes it to specific months', () => {
    expect(() => parseRRule('FREQ=YEARLY;BYMONTH=5;BYDAY=-1MO')).not.toThrow();
  });

  it('rejects a malformed BYDAY token', () => {
    expect(() => parseRRule('FREQ=WEEKLY;BYDAY=XX')).toThrow(RRuleParseError);
  });

  it('rejects INTERVAL below 1', () => {
    expect(() => parseRRule('FREQ=DAILY;INTERVAL=0')).toThrow(RRuleParseError);
  });

  it('rejects a COUNT below 1', () => {
    expect(() => parseRRule('FREQ=DAILY;COUNT=0')).toThrow(RRuleParseError);
  });

  it('rejects a BYMONTHDAY of 0 (RFC 5545 has no zeroth day)', () => {
    expect(() => parseRRule('FREQ=MONTHLY;BYMONTHDAY=0')).toThrow(RRuleParseError);
  });

  it('rejects a BYMONTH out of range', () => {
    expect(() => parseRRule('FREQ=YEARLY;BYMONTH=13')).toThrow(RRuleParseError);
  });

  it('rejects a completely malformed rule string', () => {
    expect(() => parseRRule('not a rule')).toThrow(RRuleParseError);
  });

  it('rejects an invalid WKST weekday code', () => {
    expect(() => parseRRule('FREQ=WEEKLY;WKST=XX')).toThrow(RRuleParseError);
  });

  it('rejects a malformed UNTIL', () => {
    expect(() => parseRRule('FREQ=DAILY;UNTIL=not-a-date')).toThrow(RRuleParseError);
  });

  it('rejects an UNTIL date-time without the trailing Z (must be UTC)', () => {
    expect(() => parseRRule('FREQ=DAILY;UNTIL=20260301T000000')).toThrow(RRuleParseError);
  });
});

describe('expandRecurrence: DAILY', () => {
  it('expands with COUNT', () => {
    const rule = parseRRule('FREQ=DAILY;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-06T09:00:00.000Z',
      '2026-01-07T09:00:00.000Z',
    ]);
  });

  it('respects INTERVAL', () => {
    const rule = parseRRule('FREQ=DAILY;INTERVAL=3;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-08T09:00:00.000Z',
      '2026-01-11T09:00:00.000Z',
    ]);
  });

  it('stops at UNTIL, inclusive', () => {
    const rule = parseRRule('FREQ=DAILY;UNTIL=20260107T090000Z');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-06T09:00:00.000Z',
      '2026-01-07T09:00:00.000Z',
    ]);
  });

  it('stops at a floating-date UNTIL, compared by civil date not instant', () => {
    const rule = parseRRule('FREQ=DAILY;UNTIL=20260107');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-06T09:00:00.000Z',
      '2026-01-07T09:00:00.000Z',
    ]);
  });

  it('bounds an otherwise-infinite rule by rangeEnd', () => {
    const rule = parseRRule('FREQ=DAILY');
    const result = expandRecurrence(dtstart, 'UTC', rule, {
      rangeEnd: Date.parse('2026-01-08T00:00:00.000Z'),
    });
    expect(toDates(result)).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-06T09:00:00.000Z',
      '2026-01-07T09:00:00.000Z',
    ]);
  });

  it('applies rangeStart as a lower bound', () => {
    const rule = parseRRule('FREQ=DAILY;COUNT=5');
    const result = expandRecurrence(dtstart, 'UTC', rule, {
      rangeStart: Date.parse('2026-01-07T00:00:00.000Z'),
    });
    expect(toDates(result)).toEqual([
      '2026-01-07T09:00:00.000Z',
      '2026-01-08T09:00:00.000Z',
      '2026-01-09T09:00:00.000Z',
    ]);
  });

  it('throws rather than iterating forever when neither COUNT, UNTIL nor rangeEnd bounds it', () => {
    const rule = parseRRule('FREQ=DAILY');
    expect(() => expandRecurrence(dtstart, 'UTC', rule)).toThrow(UnboundedRecurrenceError);
  });
});

describe('expandRecurrence: WEEKLY', () => {
  it('expands BYDAY, skipping any day before DTSTART in the first week', () => {
    // dtstart is Monday 2026-01-05. BYDAY=MO,WE,FR must not emit Mon-of-week-1 twice
    // and must not emit anything before the 5th.
    const rule = parseRRule('FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z', // Mon
      '2026-01-07T09:00:00.000Z', // Wed
      '2026-01-09T09:00:00.000Z', // Fri
      '2026-01-12T09:00:00.000Z', // Mon
      '2026-01-14T09:00:00.000Z', // Wed
      '2026-01-16T09:00:00.000Z', // Fri
    ]);
  });

  it('defaults BYDAY to the DTSTART weekday when omitted', () => {
    const rule = parseRRule('FREQ=WEEKLY;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-12T09:00:00.000Z',
      '2026-01-19T09:00:00.000Z',
    ]);
  });

  it('respects INTERVAL and WKST for which weeks are included', () => {
    const rule = parseRRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-19T09:00:00.000Z',
      '2026-02-02T09:00:00.000Z',
    ]);
  });
});

describe('expandRecurrence: MONTHLY', () => {
  it('expands BYMONTHDAY', () => {
    const rule = parseRRule('FREQ=MONTHLY;BYMONTHDAY=15;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-15T09:00:00.000Z',
      '2026-02-15T09:00:00.000Z',
      '2026-03-15T09:00:00.000Z',
    ]);
  });

  it('expands a negative BYMONTHDAY (from the end of the month)', () => {
    const rule = parseRRule('FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-31T09:00:00.000Z',
      '2026-02-28T09:00:00.000Z',
      '2026-03-31T09:00:00.000Z',
    ]);
  });

  it('skips months that do not have BYMONTHDAY=31', () => {
    const rule = parseRRule('FREQ=MONTHLY;BYMONTHDAY=31;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    // Jan 31, Mar 31, May 31 — Feb and Apr have no 31st and are skipped entirely.
    expect(result).toEqual([
      '2026-01-31T09:00:00.000Z',
      '2026-03-31T09:00:00.000Z',
      '2026-05-31T09:00:00.000Z',
    ]);
  });

  it('expands an ordinal BYDAY (the 2nd Friday of each month)', () => {
    const rule = parseRRule('FREQ=MONTHLY;BYDAY=2FR;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-09T09:00:00.000Z',
      '2026-02-13T09:00:00.000Z',
      '2026-03-13T09:00:00.000Z',
    ]);
  });

  it('expands a negative ordinal BYDAY (the last Sunday of each month)', () => {
    const rule = parseRRule('FREQ=MONTHLY;BYDAY=-1SU;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-25T09:00:00.000Z',
      '2026-02-22T09:00:00.000Z',
      '2026-03-29T09:00:00.000Z',
    ]);
  });

  it('skips months that have no 5th occurrence of an ordinal BYDAY weekday', () => {
    // A 5th Monday only exists in a month with 31 (or, aligned right, 30) days that starts on
    // the right weekday — most months have only 4. Jan and Feb 2026 both lack one; March is the
    // next one that has it. nthWeekdayOfMonth returns null for a month it doesn't fit, and the
    // caller (daysForMonth) is expected to skip that month entirely rather than emit anything.
    const rule = parseRRule('FREQ=MONTHLY;BYDAY=5MO;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-03-30T09:00:00.000Z',
      '2026-06-29T09:00:00.000Z',
      '2026-08-31T09:00:00.000Z',
    ]);
  });

  it('skips months with no 5th-from-the-end occurrence of an ordinal BYDAY weekday', () => {
    // Mirrors the positive-ordinal overflow above, but undershooting day 1 instead of
    // overshooting the month length — a month needs exactly 5 Fridays for -5FR to exist.
    const rule = parseRRule('FREQ=MONTHLY;BYDAY=-5FR;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-05-01T09:00:00.000Z',
      '2026-07-03T09:00:00.000Z',
      '2026-10-02T09:00:00.000Z',
    ]);
  });

  it('expands a bare BYDAY (every such weekday in the month), never before DTSTART', () => {
    // DTSTART is Monday 2026-01-05. Jan 2 is a Friday but precedes DTSTART, so per RFC 5545
    // (§3.8.5.3's own worked example does the same) it is not generated — the first Friday
    // in the results is Jan 9, and the pattern spills into February for the 5th occurrence.
    const rule = parseRRule('FREQ=MONTHLY;BYDAY=FR;COUNT=5');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-09T09:00:00.000Z',
      '2026-01-16T09:00:00.000Z',
      '2026-01-23T09:00:00.000Z',
      '2026-01-30T09:00:00.000Z',
      '2026-02-06T09:00:00.000Z',
    ]);
  });

  it('defaults to the DTSTART day-of-month, skipping months too short to have it', () => {
    const start31: ZonedFields = { ...dtstart, day: 31 };
    const rule = parseRRule('FREQ=MONTHLY;COUNT=3');
    const result = toDates(expandRecurrence(start31, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-31T09:00:00.000Z',
      '2026-03-31T09:00:00.000Z',
      '2026-05-31T09:00:00.000Z',
    ]);
  });
});

describe('expandRecurrence: YEARLY', () => {
  it('defaults to the DTSTART month/day, one occurrence per year', () => {
    const rule = parseRRule('FREQ=YEARLY;COUNT=3');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2027-01-05T09:00:00.000Z',
      '2028-01-05T09:00:00.000Z',
    ]);
  });

  it('skips years that do not have Feb 29', () => {
    const leapDay: ZonedFields = { year: 2024, month: 2, day: 29, hour: 9, minute: 0, second: 0 };
    const rule = parseRRule('FREQ=YEARLY;COUNT=2');
    const result = toDates(expandRecurrence(leapDay, 'UTC', rule));
    expect(result).toEqual(['2024-02-29T09:00:00.000Z', '2028-02-29T09:00:00.000Z']);
  });

  it('expands BYMONTH across multiple months per year', () => {
    const rule = parseRRule('FREQ=YEARLY;BYMONTH=3,9;COUNT=4');
    const result = toDates(expandRecurrence(dtstart, 'UTC', rule));
    expect(result).toEqual([
      '2026-03-05T09:00:00.000Z',
      '2026-09-05T09:00:00.000Z',
      '2027-03-05T09:00:00.000Z',
      '2027-09-05T09:00:00.000Z',
    ]);
  });
});

describe('expandRecurrence: EXDATE and RDATE', () => {
  it('excludes a matching EXDATE — and it still consumes a COUNT slot (RFC 5545 §3.8.5.1)', () => {
    const rule = parseRRule('FREQ=DAILY;COUNT=3');
    const result = toDates(
      expandRecurrence(dtstart, 'UTC', rule, {
        exdate: [{ ...dtstart, day: 6 }],
      }),
    );
    expect(result).toEqual(['2026-01-05T09:00:00.000Z', '2026-01-07T09:00:00.000Z']);
  });

  it('adds an RDATE outside the pattern', () => {
    const rule = parseRRule('FREQ=WEEKLY;COUNT=2');
    const result = toDates(
      expandRecurrence(dtstart, 'UTC', rule, {
        rdate: [{ ...dtstart, day: 8 }],
      }),
    );
    expect(result).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-08T09:00:00.000Z',
      '2026-01-12T09:00:00.000Z',
    ]);
  });

  it('EXDATE also removes a matching RDATE', () => {
    const rule = parseRRule('FREQ=WEEKLY;COUNT=1');
    const result = toDates(
      expandRecurrence(dtstart, 'UTC', rule, {
        rdate: [{ ...dtstart, day: 8 }],
        exdate: [{ ...dtstart, day: 8 }],
      }),
    );
    expect(result).toEqual(['2026-01-05T09:00:00.000Z']);
  });
});

describe('expandRecurrence: DST (NFR-3)', () => {
  it('a weekly Europe/Zagreb meeting keeps its 09:00 wall-clock time across a DST transition', () => {
    // Europe/Zagreb springs forward on 2026-03-29. A 09:00 Monday meeting either side of that
    // date must stay 09:00 local — the UTC instant is what should shift, not the wall clock.
    const zagrebStart: ZonedFields = {
      year: 2026,
      month: 3,
      day: 23,
      hour: 9,
      minute: 0,
      second: 0,
    };
    const rule = parseRRule('FREQ=WEEKLY;COUNT=2');
    const result = expandRecurrence(zagrebStart, 'Europe/Zagreb', rule);
    // Before: CET (+1) → 08:00Z. After: CEST (+2) → 07:00Z.
    expect(toDates(result)).toEqual(['2026-03-23T08:00:00.000Z', '2026-03-30T07:00:00.000Z']);
  });
});
