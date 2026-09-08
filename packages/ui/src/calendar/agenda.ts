/**
 * The agenda: a run of consecutive local days, each carrying the events that touch it.
 *
 * View logic, not domain logic — the seam `month-grid.ts` and `time-grid.ts` sit on. Events
 * arrive as UTC instants plus the viewer's IANA zone, and every zone question goes to
 * `@kairos/core`; nothing here handles a naive local time.
 *
 * **A day with nothing on it is not in the list.** That is the whole difference between an
 * agenda and a grid: a grid draws time and lets emptiness show, and an agenda draws events. A
 * run of dated heads with nothing under them is a calendar pretending to be busy.
 *
 * There are no day *starts* here, only civil fields. A head is written from `year`/`month`/`day`
 * formatted in UTC — the board header's own trick — so the reading cannot drift by a day, and
 * this file never needs the DST arithmetic the time grid does.
 */
import { civilAt, civilDayNumber, civilKey, localDayNumber } from '@kairos/core';
import { compareGridEvents } from './month-grid';
import type { GridEvent } from './month-grid';

/** One day of the list. Only days with at least one event are built. */
export interface AgendaDay<T extends GridEvent = GridEvent> {
  /** Local civil date, `YYYY-MM-DD`, in the viewer's zone. */
  key: string;
  year: number;
  /** 1–12. */
  month: number;
  day: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** All-day first, then by start — the month grid's order, because it is the same question. */
  events: T[];
}

export interface BuildAgendaOptions<T extends GridEvent> {
  /** First local day listed, `YYYY-MM-DD` in `timeZone`. */
  from: string;
  /** How many consecutive local days the list covers. */
  dayCount: number;
  /** IANA zone the list is read in — the viewer's zone, not the event's. */
  timeZone: string;
  events?: readonly T[];
}

/**
 * Build the list for a window of days.
 *
 * `endMs` is exclusive, so an event finishing at midnight belongs to the day before — but a
 * zero-length event still occupies its own day. An event spanning several days appears under
 * each of them: an agenda that showed a three-day conference only on the Monday would be hiding
 * it on the two days a reader is most likely to be checking.
 */
export function buildAgenda<T extends GridEvent>(options: BuildAgendaOptions<T>): AgendaDay<T>[] {
  const { from, dayCount, timeZone, events = [] } = options;

  const [year, month, day] = from.split('-').map(Number) as [number, number, number];
  const firstDay = civilDayNumber(year, month, day);
  const lastDay = firstDay + dayCount - 1;

  const byDayNumber = new Map<number, T[]>();

  for (const event of events) {
    const start = localDayNumber(event.startMs, timeZone);
    // Half-open: step back a millisecond so an event ending at midnight stops on the day it was
    // still running. A zero-length event keeps its own start day.
    const end = localDayNumber(Math.max(event.startMs, event.endMs - 1), timeZone);

    for (
      let dayNumber = Math.max(start, firstDay);
      dayNumber <= Math.min(end, lastDay);
      dayNumber += 1
    ) {
      const bucket = byDayNumber.get(dayNumber);
      if (bucket === undefined) byDayNumber.set(dayNumber, [event]);
      else bucket.push(event);
    }
  }

  const days: AgendaDay<T>[] = [];

  for (let dayNumber = firstDay; dayNumber <= lastDay; dayNumber += 1) {
    const bucket = byDayNumber.get(dayNumber);
    if (bucket === undefined) continue;

    const civil = civilAt(dayNumber);
    days.push({
      key: civilKey(civil.year, civil.month, civil.day),
      year: civil.year,
      month: civil.month,
      day: civil.day,
      weekday: civil.weekday,
      events: bucket.sort(compareGridEvents),
    });
  }

  return days;
}
