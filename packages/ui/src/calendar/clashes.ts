/**
 * What an event overlapping another reads as (FR-2, #165).
 *
 * The detection is `packages/core`'s (`detectConflicts`); this is the sentence the editor's strip
 * carries, and it is separate from the sheet for the reason `alerts.ts` is: what can be wrong here
 * is a reading, and a reading does not need a screen to be answered.
 *
 * **It names the nearest clash with its time.** A count on its own (`Overlaps 3 events.`) is a
 * sentence nobody can check: the reader would have to open each event to find out whether the
 * clash is the one they already know about. A name and a time can be checked against the board
 * without leaving the sheet.
 *
 * **The rest are a count for the eye and named in full for the ear** — the alerts row's own
 * collapse, and for its reason: the strip is one line above a pinned footer at 390dp, where a list
 * of three names would push the form it belongs to off the screen, and `and 2 more` is a thing to
 * look at rather than a thing to hear.
 */
import { clockFormat } from './clock';

/** One event the draft overlaps, as the sheet is told about it. Nearest first. */
export interface Clash {
  title: string;
  /** UTC instant, milliseconds. */
  startMs: number;
  /** UTC instant, milliseconds, exclusive. */
  endMs: number;
}

export interface ClashReading {
  /** The zone every time on the sheet is read in — the board's, never the machine's. */
  timeZone: string;
  locale?: string;
}

/** The strip's sentence and what a screen reader hears instead, or `null` for no clash at all. */
export function describeClashes(
  clashes: readonly Clash[],
  reading: ClashReading,
): { message: string; spoken: string } | null {
  const [first, ...rest] = clashes;
  if (first === undefined) return null;
  const clock = clockFormat(reading.locale, reading.timeZone);
  const name = (clash: Clash) =>
    `${clash.title}, ${clock.format(new Date(clash.startMs))} – ${clock.format(new Date(clash.endMs))}`;

  return {
    message:
      rest.length === 0
        ? `Overlaps ${name(first)}.`
        : `Overlaps ${name(first)}, and ${rest.length} more.`,
    // Semicolons rather than commas: every name already holds a comma before its time, and a
    // reader hearing one list of six parts cannot tell where an event ends.
    spoken: `Overlaps ${clashes.map(name).join('; ')}.`,
  };
}
