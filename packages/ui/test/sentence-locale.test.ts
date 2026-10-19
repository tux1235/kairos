import { describe, expect, it } from 'vitest';

import { sentenceLocale } from '../src/calendar/sentence-locale';

describe('sentenceLocale', () => {
  it('reads a 12-hour, month-first locale', () => {
    expect(sentenceLocale('en-US')).toEqual({ hourCycle: 12, dateOrder: 'mdy' });
  });

  it('reads a 24-hour, day-first locale', () => {
    expect(sentenceLocale('en-GB')).toEqual({ hourCycle: 24, dateOrder: 'dmy' });
    expect(sentenceLocale('hr-HR')).toEqual({ hourCycle: 24, dateOrder: 'dmy' });
  });

  it('asks for the day and month alone, so a year-first locale still has an order', () => {
    // Japanese writes a whole date year first, but the day and month alone as 3/2, month first.
    expect(sentenceLocale('ja-JP').dateOrder).toBe('mdy');
  });
});
