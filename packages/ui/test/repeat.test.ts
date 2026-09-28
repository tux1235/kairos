/**
 * The Repeat row's five presets, and the rules it must not rewrite (FR-5, #115).
 *
 * The row offers Never, Daily, Weekly, Monthly and Yearly (#350). Anything else — a rule that arrived from the
 * server or an import — is read as `custom` and **kept verbatim**: the phone draws it through
 * `packages/core`'s engine, and an edit that does not touch the Repeat row must not flatten
 * `FREQ=WEEKLY;BYDAY=MO,WE` into `FREQ=WEEKLY`.
 */
import { describe, expect, it } from 'vitest';
import { describeRepeat, repeatOf, ruleFor } from '../src/calendar/repeat';

describe('repeatOf', () => {
  it('reads no rule as never', () => {
    expect(repeatOf(null)).toBe('never');
  });

  it.each([
    ['FREQ=DAILY', 'daily'],
    ['FREQ=WEEKLY', 'weekly'],
    ['FREQ=MONTHLY', 'monthly'],
    ['FREQ=YEARLY', 'yearly'],
  ] as const)('reads %s as %s', (rule, repeat) => {
    expect(repeatOf(rule)).toBe(repeat);
  });

  it('reads an explicit INTERVAL=1 as the preset it spells', () => {
    expect(repeatOf('FREQ=WEEKLY;INTERVAL=1')).toBe('weekly');
  });

  it.each([
    'FREQ=WEEKLY;BYDAY=MO,WE',
    'FREQ=DAILY;INTERVAL=2',
    'FREQ=MONTHLY;COUNT=6',
    'FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'FREQ=WEEKLY;UNTIL=20261231T000000Z',
  ])('reads %s as custom', (rule) => {
    expect(repeatOf(rule)).toBe('custom');
  });

  it('reads a rule the engine cannot parse as custom rather than never', () => {
    // Calling it "never" would offer to save it away on the next edit.
    expect(repeatOf('FREQ=HOURLY')).toBe('custom');
    expect(repeatOf('not a rule')).toBe('custom');
  });
});

describe('ruleFor', () => {
  it.each([
    ['never', null],
    ['daily', 'FREQ=DAILY'],
    ['weekly', 'FREQ=WEEKLY'],
    ['monthly', 'FREQ=MONTHLY'],
    ['yearly', 'FREQ=YEARLY'],
  ] as const)('writes %s as %s', (repeat, rule) => {
    expect(ruleFor(repeat)).toBe(rule);
  });
});

describe('describeRepeat', () => {
  /** Wednesday 9 September 2026, 00:30 in Zagreb — still Tuesday the 8th in UTC. */
  const WED_9_EARLY = Date.UTC(2026, 8, 8, 22, 30);
  const reading = { timeZone: 'Europe/Zagreb', locale: 'en-GB' };

  it('says the day a weekly or monthly event lands on, in the zone it is read in', () => {
    // Read in UTC this would be Tuesday the 8th — the zone is what makes it Wednesday the 9th.
    expect(describeRepeat('weekly', WED_9_EARLY, reading)).toBe('Weekly on Wednesday');
    expect(describeRepeat('monthly', WED_9_EARLY, reading)).toBe('Monthly on day 9');
  });

  it('says the date a yearly event comes back on (#350)', () => {
    // A birthday: the rule carries no date, so the row is the only place to check which one.
    expect(describeRepeat('yearly', WED_9_EARLY, reading)).toBe('Yearly on 9 September');
  });

  it('needs no date for the rest', () => {
    expect(describeRepeat('never', WED_9_EARLY, reading)).toBe('Never');
    expect(describeRepeat('daily', WED_9_EARLY, reading)).toBe('Daily');
    expect(describeRepeat('custom', WED_9_EARLY, reading)).toBe('Custom');
  });
});
