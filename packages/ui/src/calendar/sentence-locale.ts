import type { ParseEventTextOptions } from '@kairos/core';

/**
 * What FR-12's sentence parser needs to know about the locale (#765, NFR-7): its clock, and how
 * it writes a day and month as numbers.
 *
 * **The locale's own clock, not Kairos's.** Kairos shows every time as 24-hour (`clock.ts`), but
 * what a person *types* follows the clock they live by: in `en-US`, "call 2:30" means the
 * afternoon, and reading it as 02:30 would be a wrong time.
 *
 * Anything `Intl` can't answer is left out rather than guessed, and the parser keeps its own
 * defaults: a 12-hour clock, where "9:30" alone isn't read, and no numeric dates at all.
 */
export function sentenceLocale(
  locale: string | undefined,
): Pick<ParseEventTextOptions, 'hourCycle' | 'dateOrder'> {
  const reading: Pick<ParseEventTextOptions, 'hourCycle' | 'dateOrder'> = {};

  // Hermes may leave `hourCycle` out of `resolvedOptions`, which is the case left to the default.
  const cycle = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hourCycle;
  if (cycle === 'h11' || cycle === 'h12') reading.hourCycle = 12;
  if (cycle === 'h23' || cycle === 'h24') reading.hourCycle = 24;

  // The day and month alone, as numbers: what "3/2" is read against. 2 March, so the two differ.
  const order = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'numeric',
    timeZone: 'UTC',
  })
    .formatToParts(Date.UTC(2021, 2, 2))
    .map((part) => part.type)
    .filter((type) => type === 'day' || type === 'month')
    .join(' ');
  if (order === 'day month') reading.dateOrder = 'dmy';
  if (order === 'month day') reading.dateOrder = 'mdy';

  return reading;
}
