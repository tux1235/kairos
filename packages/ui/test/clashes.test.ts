/**
 * What a clash reads as (FR-2, #165).
 *
 * The detection is `packages/core`'s; this is the sentence, and the sentence has one job the
 * count-only version could not do — let the reader check it against the board without opening
 * anything. So the nearest clash is named with its time, and the rest are a count for the eye and
 * named in full for the ear.
 */
import { describe, expect, it } from 'vitest';
import { describeClashes } from '../src/calendar/clashes';

const ZAGREB = 'Europe/Zagreb';
/** Local Zagreb midnight, 10 September 2026 (CEST). */
const SEP_10 = Date.UTC(2026, 8, 9, 22);
const HOUR = 3_600_000;
const reading = { locale: 'en-GB', timeZone: ZAGREB };

const standup = { title: 'Standup', startMs: SEP_10 + 10 * HOUR, endMs: SEP_10 + 10.5 * HOUR };
const paper = { title: 'Paper 2', startMs: SEP_10 + 11 * HOUR, endMs: SEP_10 + 13 * HOUR };
const review = { title: 'Review', startMs: SEP_10 + 12 * HOUR, endMs: SEP_10 + 14 * HOUR };

describe('what a clash says', () => {
  it('says nothing at all when there is none', () => {
    expect(describeClashes([], reading)).toBeNull();
  });

  it('names the one it overlaps, with the time to check it by', () => {
    expect(describeClashes([standup], reading)).toEqual({
      message: 'Overlaps Standup, 10:00 – 10:30.',
      spoken: 'Overlaps Standup, 10:00 – 10:30.',
    });
  });

  it('names the first and counts the rest, so the row stays one line at 390dp', () => {
    expect(describeClashes([standup, paper, review], reading)).toEqual({
      message: 'Overlaps Standup, 10:00 – 10:30, and 2 more.',
      spoken: 'Overlaps Standup, 10:00 – 10:30; Paper 2, 11:00 – 13:00; Review, 12:00 – 14:00.',
    });
  });

  it('counts one other as one, not as a plural', () => {
    expect(describeClashes([standup, paper], reading)?.message).toBe(
      'Overlaps Standup, 10:00 – 10:30, and 1 more.',
    );
  });

  it('reads the times in the zone it is given, not the machine’s', () => {
    expect(describeClashes([standup], { ...reading, timeZone: 'Pacific/Auckland' })?.message).toBe(
      'Overlaps Standup, 20:00 – 20:30.',
    );
  });
});
