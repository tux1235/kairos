/**
 * Which calendars need saying where they came from (#250, FR-2, NFR-6).
 *
 * The rule under test is *when*, not *what*: a calendar whose name is its own is named by it, and
 * only a name two calendars share earns the line underneath that tells them apart.
 */
import { describe, expect, it } from 'vitest';
import { repeatedNames } from '../src/calendar/calendar-names';

describe('repeatedNames', () => {
  it('finds nothing to qualify when every calendar has its own name', () => {
    expect(repeatedNames([{ name: 'Personal' }, { name: 'Work' }]).size).toBe(0);
  });

  it('finds a name two calendars share', () => {
    const repeated = repeatedNames([{ name: 'Personal' }, { name: 'Work' }, { name: 'Work' }]);

    expect([...repeated]).toEqual(['Work']);
  });

  it('finds every name that repeats, not only the first', () => {
    const repeated = repeatedNames([
      { name: 'Work' },
      { name: 'Work' },
      { name: 'Family' },
      { name: 'Family' },
      { name: 'Personal' },
    ]);

    expect([...repeated].sort()).toEqual(['Family', 'Work']);
  });

  it('reads three of a name as one collision, not two', () => {
    expect([...repeatedNames([{ name: 'Work' }, { name: 'Work' }, { name: 'Work' }])]).toEqual([
      'Work',
    ]);
  });

  // The device case: the Google account's primary calendar is named by its address, so a second
  // connected account's primary collides with it exactly (#250, found 2026-09-22).
  it('catches two accounts whose primary calendar is named by the same address', () => {
    const repeated = repeatedNames([
      { name: 'maya@gmail.com' },
      { name: 'maya@gmail.com' },
      { name: 'Birthdays' },
    ]);

    expect(repeated.has('maya@gmail.com')).toBe(true);
    expect(repeated.has('Birthdays')).toBe(false);
  });

  // `Work` and `work` are two different readings. Folding case would qualify a pair that a reader
  // can already tell apart, which is the noise this rule exists to avoid.
  it('reads a difference in case as a difference in name', () => {
    expect(repeatedNames([{ name: 'Work' }, { name: 'work' }]).size).toBe(0);
  });

  it('has nothing to say about an empty list', () => {
    expect(repeatedNames([]).size).toBe(0);
  });
});
