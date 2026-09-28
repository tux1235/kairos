/**
 * The Repeat row's presets, and how a stored rule reads against them (FR-5, #115).
 *
 * **Four presets are all the row writes, and they are written here rather than by `packages/core`**
 * — the owner's call on #115. `core` parses and expands RRULEs and has no formatter; three fixed
 * strings are not expansion, and nothing on the phone ever builds a rule from parts. Reading one
 * back goes through `parseRRule`, so what counts as "weekly" is the engine's answer, not a string
 * comparison.
 *
 * **A rule the presets cannot say is `custom`, and is kept exactly as it was.** It arrives from
 * the server or an import (`FREQ=WEEKLY;BYDAY=MO,WE`), the board draws it through the engine, and
 * an edit that leaves the Repeat row alone must not flatten it into something simpler.
 */
import { parseRRule } from '@kairos/core';

export type Repeat = 'never' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

/** The choices the row offers, in the order it offers them. `custom` is shown, never chosen. */
export const REPEAT_PRESETS = ['never', 'daily', 'weekly', 'monthly', 'yearly'] as const;

export type RepeatPreset = (typeof REPEAT_PRESETS)[number];

const RULES: Record<Exclude<RepeatPreset, 'never'>, string> = {
  daily: 'FREQ=DAILY',
  weekly: 'FREQ=WEEKLY',
  monthly: 'FREQ=MONTHLY',
  yearly: 'FREQ=YEARLY',
};

/** How a stored rule reads on the row. */
export function repeatOf(rule: string | null): Repeat {
  if (rule === null) return 'never';
  let parsed;
  try {
    parsed = parseRRule(rule);
  } catch {
    // Unreadable is not the same as absent: reading it as `never` would offer to drop it.
    return 'custom';
  }
  const plain =
    parsed.interval === 1 &&
    parsed.count === undefined &&
    parsed.until === undefined &&
    parsed.byDay === undefined &&
    parsed.byMonthDay === undefined &&
    parsed.byMonth === undefined;
  if (!plain) return 'custom';
  if (parsed.freq === 'DAILY') return 'daily';
  if (parsed.freq === 'WEEKLY') return 'weekly';
  if (parsed.freq === 'MONTHLY') return 'monthly';
  if (parsed.freq === 'YEARLY') return 'yearly';
  return 'custom';
}

/** The rule a preset writes. `null` is no rule at all, which is what `0001` stores for one-offs. */
export function ruleFor(repeat: RepeatPreset): string | null {
  return repeat === 'never' ? null : RULES[repeat];
}

export interface RepeatReading {
  /** The viewer's zone: the day an event lands on is a fact about a zone, not about an instant. */
  timeZone: string;
  locale?: string;
}

/**
 * What a choice reads, said against the day the event starts on.
 *
 * `Weekly on Thursday` rather than `Weekly`, because the rule itself carries no day — the engine
 * takes it from the start — and the row is the only place a person can check which one that is
 * before every week of the term is filled with it. `Monthly on day 10` rather than an ordinal: an
 * ordinal is a grammar per language, and a number is not (NFR-7). `Yearly on 25 December` says the
 * date in the locale's own order, for the same reason (#350).
 */
export function describeRepeat(repeat: Repeat, startMs: number, reading: RepeatReading): string {
  const on = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(reading.locale, { ...options, timeZone: reading.timeZone }).format(
      new Date(startMs),
    );
  if (repeat === 'daily') return 'Daily';
  if (repeat === 'weekly') return 'Weekly on ' + on({ weekday: 'long' });
  if (repeat === 'monthly') return 'Monthly on day ' + on({ day: 'numeric' });
  if (repeat === 'yearly') return 'Yearly on ' + on({ day: 'numeric', month: 'long' });
  if (repeat === 'custom') return 'Custom';
  return 'Never';
}
