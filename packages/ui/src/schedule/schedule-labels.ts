import { clockFormat } from '../calendar/clock';
import type { CivilDate, TimeOfDay } from '../calendar/event-draft';

/**
 * How a Schedule Job writes its days and times (#362). A job's days are civil dates with no zone
 * of their own — the zone is the job's — so they are formatted as UTC calendar days, never moved.
 */
export function civilDayLabel(date: CivilDate, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(date.year, date.month - 1, date.day)));
}

/** The one clock (`clock.ts`), for a wall-clock reading that belongs to no instant. */
export function timeOfDayLabel(time: TimeOfDay, locale?: string): string {
  return clockFormat(locale, 'UTC').format(new Date(Date.UTC(1970, 0, 1, time.hour, time.minute)));
}
