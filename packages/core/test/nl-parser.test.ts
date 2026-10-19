import { describe, expect, it } from 'vitest';
import { InvalidTimeZoneError, parseEventText } from '../src/index.js';

const timeZone = 'Europe/Zagreb';
// 2026-01-05 is a Monday.
const monday = Date.UTC(2026, 0, 5, 8, 0, 0);

describe('parseEventText', () => {
  it('parses the FR-12 spec example in full', () => {
    const draft = parseEventText('coffee with Ana thursday 3pm at Kaffeine for 45m', {
      now: monday,
      timeZone,
    });
    expect(draft.title).toBe('coffee with Ana');
    expect(draft.location).toBe('Kaffeine');
    expect(new Date(draft.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 8, 14, 0, 0)).toISOString(), // Thursday 15:00 CET = 14:00Z
    );
    expect(draft.endMs).toBe((draft.startMs as number) + 45 * 60_000);
  });

  it('is pure title with no recognisable date, time, duration or location', () => {
    const draft = parseEventText('Buy milk', { now: monday, timeZone });
    expect(draft).toEqual({ title: 'Buy milk' });
  });

  it('requires both a date and a time to produce a start instant — a bare date alone parses to nothing', () => {
    const draft = parseEventText('lunch thursday', { now: monday, timeZone });
    expect(draft).toEqual({ title: 'lunch thursday' });
  });

  it('requires both a date and a time — a bare time alone parses to nothing either', () => {
    const draft = parseEventText('standup 9am', { now: monday, timeZone });
    expect(draft).toEqual({ title: 'standup 9am' });
  });

  it('resolves "today" to the reference date', () => {
    const draft = parseEventText('call mom today 6pm', { now: monday, timeZone });
    expect(new Date(draft.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 5, 17, 0, 0)).toISOString(),
    );
    expect(draft.title).toBe('call mom');
  });

  it('resolves "tomorrow" to the day after the reference date', () => {
    const draft = parseEventText('gym tomorrow 7am', { now: monday, timeZone });
    expect(new Date(draft.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 6, 6, 0, 0)).toISOString(),
    );
  });

  it('resolves a bare weekday to the closest upcoming occurrence, including today itself', () => {
    const draft = parseEventText('standup monday 9am', { now: monday, timeZone });
    expect(new Date(draft.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 5, 8, 0, 0)).toISOString(), // same Monday, 09:00 CET
    );
  });

  it('resolves "next <weekday>" to one week after the closest upcoming occurrence', () => {
    const draft = parseEventText('standup next monday 9am', { now: monday, timeZone });
    expect(new Date(draft.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 12, 8, 0, 0)).toISOString(), // the following Monday
    );
  });

  it('treats 12am as midnight and 12pm as noon, not 24:00/00:00 arithmetic', () => {
    const midnight = parseEventText('reset friday 12am', { now: monday, timeZone });
    expect(new Date(midnight.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 8, 23, 0, 0)).toISOString(), // Friday 00:00 CET = Thursday 23:00Z
    );
    const noon = parseEventText('lunch friday 12pm', { now: monday, timeZone });
    expect(new Date(noon.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 9, 11, 0, 0)).toISOString(), // Friday 12:00 CET = 11:00Z
    );
  });

  it('parses minutes in a 12-hour time', () => {
    const draft = parseEventText('call friday 3:15pm', { now: monday, timeZone });
    expect(new Date(draft.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 9, 14, 15, 0)).toISOString(),
    );
  });

  it('parses a 24-hour time', () => {
    const draft = parseEventText('review friday 15:30', { now: monday, timeZone });
    expect(new Date(draft.startMs as number).toISOString()).toBe(
      new Date(Date.UTC(2026, 0, 9, 14, 30, 0)).toISOString(),
    );
  });

  it.each([
    ['30m', 30],
    ['30min', 30],
    ['30 minutes', 30],
    ['1h', 60],
    ['1hr', 60],
    ['2 hours', 120],
  ])('parses a duration written as "%s"', (token, minutes) => {
    const draft = parseEventText(`sync friday 10am for ${token}`, { now: monday, timeZone });
    expect(draft.endMs).toBe((draft.startMs as number) + minutes * 60_000);
  });

  it('leaves endMs unset when no duration is given', () => {
    const draft = parseEventText('sync friday 10am', { now: monday, timeZone });
    expect(draft.startMs).toBeDefined();
    expect(draft.endMs).toBeUndefined();
  });

  it('is case-insensitive throughout', () => {
    const draft = parseEventText('Standup THURSDAY 9AM AT The Office', { now: monday, timeZone });
    expect(draft.location).toBe('The Office');
    expect(draft.title).toBe('Standup');
  });

  it('reads no place from a sentence it could not read a start from', () => {
    const draft = parseEventText('look at the calendar', { now: monday, timeZone });
    expect(draft).toEqual({ title: 'look at the calendar' });
  });

  it('returns an unread sentence exactly as typed, whitespace and all', () => {
    expect(parseEventText('  lunch  thursday ', { now: monday, timeZone })).toEqual({
      title: '  lunch  thursday ',
    });
  });

  it('defaults to a Monday week and a 12-hour clock, which reads no H:MM without am/pm', () => {
    expect(parseEventText('plan next friday 10am', { now: monday, timeZone }).startMs).toBe(
      Date.UTC(2026, 0, 16, 9, 0, 0),
    );
    expect(parseEventText('review friday 9:30', { now: monday, timeZone })).toEqual({
      title: 'review friday 9:30',
    });
  });

  it('never throws, whatever it is given', () => {
    for (const text of ['', '   ', '@', 'at', 'for', 'the 99th 3pm', 'feb 0 3pm', '0/0 3pm']) {
      expect(() => parseEventText(text, { now: monday, timeZone, dateOrder: 'dmy' })).not.toThrow();
    }
  });

  it('has no location when nothing trails an "at"', () => {
    const draft = parseEventText('coffee with Ana thursday 3pm', { now: monday, timeZone });
    expect(draft.location).toBeUndefined();
  });

  it('collapses leftover whitespace in the title after stripping matched tokens', () => {
    const draft = parseEventText('  coffee   thursday   3pm  ', { now: monday, timeZone });
    expect(draft.title).toBe('coffee');
  });

  it('returns an empty title when the whole input is consumed by recognised tokens', () => {
    const draft = parseEventText('thursday 3pm for 30m', { now: monday, timeZone });
    expect(draft.title).toBe('');
  });

  it('throws on a zone that does not exist — a caller bug, not a sentence to leave unread', () => {
    expect(() =>
      parseEventText('gym friday 7am', { now: monday, timeZone: 'Mars/Olympus' }),
    ).toThrow(InvalidTimeZoneError);
  });

  it('ignores a duration of zero rather than producing a zero-length event silently', () => {
    const draft = parseEventText('sync friday 10am for 0m', { now: monday, timeZone });
    expect(draft.endMs).toBeUndefined();
    expect(draft.title).toBe('sync for 0m');
  });
});
