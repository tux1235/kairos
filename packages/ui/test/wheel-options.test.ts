/**
 * What the wheels are made of.
 *
 * Two kinds of thing can be wrong here and neither needs a screen: the arithmetic (how many days
 * February has, where a scroll offset lands) and the locale (which column comes first, what an
 * hour reads as). Both are asserted here so the components above can be about behaviour.
 */
import { describe, expect, it } from 'vitest';
import {
  WHEEL_ITEM_HEIGHT,
  indexAtOffset,
  indexOfValue,
  loopHome,
  loopRepeats,
  offsetForIndex,
} from '../src/components/wheel-geometry';
import {
  dateFieldOrder,
  dayOptions,
  daysInMonth,
  hourOptions,
  minuteOptions,
  monthOptions,
  yearOptions,
} from '../src/calendar/wheel-options';

describe('where a wheel comes to rest', () => {
  it('reads the nearest row, in both directions', () => {
    expect(indexAtOffset(0, 10)).toBe(0);
    expect(indexAtOffset(WHEEL_ITEM_HEIGHT * 3, 10)).toBe(3);
    expect(indexAtOffset(WHEEL_ITEM_HEIGHT * 3 + 1, 10)).toBe(3);
    expect(indexAtOffset(WHEEL_ITEM_HEIGHT * 2.6, 10)).toBe(3);
  });

  it('clamps an overscroll rather than reporting a row that is not there', () => {
    // Both platforms rubber-band past the ends, and a picker that answered "row 12 of 10" would
    // hand the editor an undefined value at the exact moment the user let go.
    expect(indexAtOffset(WHEEL_ITEM_HEIGHT * 40, 10)).toBe(9);
    expect(indexAtOffset(-WHEEL_ITEM_HEIGHT * 3, 10)).toBe(0);
  });

  it('survives a scroll position read before there is anything to measure', () => {
    expect(indexAtOffset(Number.NaN, 10)).toBe(0);
    expect(indexAtOffset(0, 0)).toBe(0);
  });

  it('puts a row back where it was read from', () => {
    expect(offsetForIndex(indexAtOffset(offsetForIndex(7), 10))).toBe(offsetForIndex(7));
  });

  it('falls back to the first row for a value the wheel does not carry', () => {
    const options = [{ value: 5, label: '5' }];
    expect(indexOfValue(options, 5)).toBe(0);
    expect(indexOfValue(options, 9)).toBe(0);
  });
});

describe('the clock wheels', () => {
  it('offers every hour of a 24-hour day, with no day period in any locale', () => {
    expect(hourOptions('en-GB')).toHaveLength(24);
    expect(hourOptions('en-GB')[0]).toEqual({ value: 0, label: '00' });
    expect(hourOptions('en-GB')[9]).toEqual({ value: 9, label: '09' });
    expect(hourOptions('en-GB')[23]?.label).toBe('23');

    // The reading is the product's, not the locale's (`clock.ts`). A 12-hour locale used to put
    // `09 AM` on the hour column beside a bare `00` on the minute one — two columns answering
    // different questions, which is why the pair stopped reading as a single time.
    expect(hourOptions('en-US')[9]).toEqual({ value: 9, label: '09' });
    expect(hourOptions('en-US')[21]?.label).toBe('21');
  });

  it('sets both columns to the same width, so a spin does not make the reading move', () => {
    // Tabular figures only hold a column still if every label is the same length: `9` under `09`
    // shifts the whole reading sideways as the wheel passes it.
    for (const option of [...hourOptions('en-GB'), ...minuteOptions('en-GB')]) {
      expect(option.label).toHaveLength(2);
    }
  });

  it('offers every minute, which is the reason it replaced the stepper', () => {
    const minutes = minuteOptions('en-GB');

    expect(minutes).toHaveLength(60);
    expect(minutes[7]).toEqual({ value: 7, label: '07' });
    expect(minutes[59]?.label).toBe('59');
  });
});

describe('the date wheels', () => {
  it('gives each month the days it actually has', () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 9)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);

    expect(dayOptions(2026, 2, 'en-GB')).toHaveLength(28);
    expect(dayOptions(2028, 2, 'en-GB')).toHaveLength(29);
  });

  it('names the months rather than numbering them', () => {
    const months = monthOptions('en-GB');

    expect(months).toHaveLength(12);
    expect(months[1]).toEqual({ value: 2, label: 'Feb' });
  });

  it('offers a decade back and half a century forward of the year it opened on', () => {
    const years = yearOptions(2026, 'en-GB');

    expect(years[0]?.value).toBe(2016);
    expect(years[years.length - 1]?.value).toBe(2076);
    // Grouped digits would read 2,026 in most locales, which is not a year.
    expect(years[10]).toEqual({ value: 2026, label: '2026' });
  });

  it('orders the columns the way the locale writes a date', () => {
    // A picker that reads day–month–year to someone who writes month/day/year is the same class
    // of error as a naive local time: legible, and about a different date.
    expect(dateFieldOrder('en-GB')).toEqual(['day', 'month', 'year']);
    expect(dateFieldOrder('en-US')).toEqual(['month', 'day', 'year']);
  });
});

describe('a wheel whose ends join', () => {
  it('repeats an odd number of times, so one copy has as much run-up above as below', () => {
    const repeats = loopRepeats(24);
    const home = loopHome(24, repeats);
    expect(repeats % 2).toBe(1);
    expect(24 * repeats - (home + 24)).toBe(home);
  });

  it('keeps a spin worth of rows either side of the copy it rests in', () => {
    // A flick has to run out of momentum before it runs out of rows, or the ends stop being
    // adjacent at exactly the moment a spin was worth doing.
    expect(loopHome(24, loopRepeats(24))).toBeGreaterThanOrEqual(48);
    expect(loopHome(60, loopRepeats(60))).toBeGreaterThanOrEqual(48);
  });

  it('puts 00 in the row after 59, which is the whole point', () => {
    const repeats = loopRepeats(60);
    const rows = 60 * repeats;
    const last = loopHome(60, repeats) + 59;
    expect(indexAtOffset(offsetForIndex(last), rows) % 60).toBe(59);
    expect(indexAtOffset(offsetForIndex(last + 1), rows) % 60).toBe(0);
  });

  it('is one copy and no run-up when a wheel does not loop', () => {
    expect(loopRepeats(0)).toBe(1);
    expect(loopHome(24, 1)).toBe(0);
  });
});
