/**
 * What the date and time wheels are made of: the values they carry and the words they read in.
 *
 * Pure, and separate from the components for the same reason `time-grid.ts` is separate from the
 * view that draws it — the parts that can be wrong here are arithmetic (how many days February
 * has this year) and locale (which column comes first), and both are answerable without a screen.
 *
 * Nothing here takes a time zone. These wheels set **civil** fields — the day, the hour, the
 * minute a person means — and turning those into an instant is `event-draft.ts`'s job, through
 * `@kairos/core`. A zone in this file would be a second conversion to disagree with that one.
 */
import type { WheelOption } from '../components/wheel-geometry';

/** The three fields of a date, in the order the locale writes them. */
export type DateField = 'day' | 'month' | 'year';

/** Years the wheel offers around the one it opened on. */
const YEARS_BACK = 10;
const YEARS_FORWARD = 50;

/**
 * A day with no zone and no DST, used only to make `Intl` produce a word for a number.
 *
 * Formatted in UTC throughout: these labels name an hour or a month in the abstract, and a zone
 * could only move them.
 */
function utcDay(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

/** How many days that month has, Gregorian, including the leap-year rule. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * `00` … `23` and `00` … `59`, as `clock.ts` writes them everywhere else.
 *
 * Zero-padded numbers rather than a formatted hour, which is what removes the day period: an
 * `Intl` hour in a 12-hour locale reads `09 AM`, so the hour column carried a word the minute
 * column had no answer to and the two stopped reading as one time. Padded to two digits for the
 * same reason every time in this product is — a column of readings that changes width as it
 * spins is the one thing a timetable may never do.
 */
function twoDigitOptions(count: number, locale?: string): WheelOption[] {
  const digits = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false });
  return Array.from({ length: count }, (_, value) => ({ value, label: digits.format(value) }));
}

/** The 24 hours of a day, `00` to `23`. */
export function hourOptions(locale?: string): WheelOption[] {
  return twoDigitOptions(24, locale);
}

/** Every minute of the hour. The whole point of the wheel: 15-minute steps are not a unit of time. */
export function minuteOptions(locale?: string): WheelOption[] {
  return twoDigitOptions(60, locale);
}

/** The days that month actually has — 28, 29, 30 or 31 of them. */
export function dayOptions(year: number, month: number, locale?: string): WheelOption[] {
  const digits = new Intl.NumberFormat(locale, { useGrouping: false });
  return Array.from({ length: daysInMonth(year, month) }, (_, index) => ({
    value: index + 1,
    label: digits.format(index + 1),
  }));
}

/** The twelve months, named rather than numbered: `Feb` is unmistakable where `02` is not. */
export function monthOptions(locale?: string): WheelOption[] {
  const name = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, index) => ({
    value: index + 1,
    label: name.format(utcDay(2021, index + 1, 1)),
  }));
}

/**
 * A window of years around the one the picker opened on.
 *
 * Bounded because a wheel is a list and a list of every year is unusable. The caller holds it
 * still while the picker is open: a window that recentred on every year set rebuilt the rows
 * under the finger, and the wheel jumped to find its value again after each spin. Reopening on a
 * far year centres the next window there, so nothing is out of reach.
 */
export function yearOptions(year: number, locale?: string): WheelOption[] {
  const digits = new Intl.NumberFormat(locale, { useGrouping: false });
  return Array.from({ length: YEARS_BACK + YEARS_FORWARD + 1 }, (_, index) => {
    const value = year - YEARS_BACK + index;
    return { value, label: digits.format(value) };
  });
}

/**
 * Which column comes first, asked of the locale rather than assumed.
 *
 * A picker that reads day–month–year to someone who writes month/day/year is the same class of
 * error as rendering a naive local time: it is legible, and it is about a different date than
 * the one the reader thinks they are setting.
 */
export function dateFieldOrder(locale?: string): DateField[] {
  const parts = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(utcDay(2021, 1, 1));

  const order = parts
    .map((part) => part.type)
    .filter((type): type is DateField => type === 'day' || type === 'month' || type === 'year');

  // A locale that somehow named fewer than three of them still gets a whole date to set.
  return order.length === 3 ? order : ['day', 'month', 'year'];
}
