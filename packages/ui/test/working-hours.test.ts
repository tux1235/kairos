import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORKING_HOURS,
  clampWorkingHours,
  formatWorkingHours,
  setWorkingEnd,
  setWorkingStart,
} from '../src/calendar/working-hours';

describe('setWorkingStart', () => {
  it('moves the start and leaves an end that is still after it', () => {
    expect(setWorkingStart(DEFAULT_WORKING_HOURS, 7)).toEqual({ startHour: 7, endHour: 17 });
  });

  it('carries the end with it rather than letting the two cross', () => {
    // 18:00 to 17:00 is not a working day, and a wheel that can be left resting on one is the
    // class of bug the date wheel's own clamp exists to prevent.
    expect(setWorkingStart(DEFAULT_WORKING_HOURS, 18)).toEqual({ startHour: 18, endHour: 19 });
  });

  it('keeps an hour left in the day', () => {
    expect(setWorkingStart(DEFAULT_WORKING_HOURS, 23)).toEqual({ startHour: 22, endHour: 23 });
  });
});

describe('setWorkingEnd', () => {
  it('moves the end and leaves a start that is still before it', () => {
    expect(setWorkingEnd(DEFAULT_WORKING_HOURS, 21)).toEqual({ startHour: 9, endHour: 21 });
  });

  it('carries the start back rather than letting the two cross', () => {
    expect(setWorkingEnd(DEFAULT_WORKING_HOURS, 8)).toEqual({ startHour: 7, endHour: 8 });
  });

  it('keeps an hour left in the day', () => {
    expect(setWorkingEnd({ startHour: 0, endHour: 8 }, 0)).toEqual({ startHour: 0, endHour: 1 });
  });
});

describe('clampWorkingHours', () => {
  it('leaves a pair that is already an interval alone', () => {
    expect(clampWorkingHours({ startHour: 6, endHour: 14 })).toEqual({
      startHour: 6,
      endHour: 14,
    });
  });

  it('makes an impossible stored pair into one that exists', () => {
    // What an older build, or a hand-edited store, can hand back.
    expect(clampWorkingHours({ startHour: 30, endHour: -4 })).toEqual({
      startHour: 0,
      endHour: 1,
    });
    expect(clampWorkingHours({ startHour: 17, endHour: 9 })).toEqual({
      startHour: 8,
      endHour: 9,
    });
  });
});

describe('formatWorkingHours', () => {
  it('reads in the one clock: two digits, 00–23, never a day period', () => {
    expect(formatWorkingHours({ startHour: 9, endHour: 17 }, 'en-GB')).toBe('09:00 – 17:00');
    expect(formatWorkingHours({ startHour: 0, endHour: 23 }, 'en-GB')).toBe('00:00 – 23:00');
  });

  it('keeps the 24-hour reading in a locale that writes 12-hour times', () => {
    expect(formatWorkingHours({ startHour: 13, endHour: 21 }, 'en-US')).toBe('13:00 – 21:00');
  });
});
