/**
 * The agenda: a run of consecutive local days, each carrying the events that touch it.
 *
 * View logic, not domain logic — the seam `month-grid.ts` and `time-grid.ts` sit on. Events
 * arrive as UTC instants plus the viewer's IANA zone, and every zone question goes to
 * `@kairos/core`; nothing here handles a naive local time.
 *
 * **A day with nothing on it is not in the list.** That is the whole difference between an
 * agenda and a grid: a grid draws time and lets emptiness show, and an agenda draws events. A
 * run of dated heads with nothing under them is a calendar pretending to be busy. A day with only
 * tasks due on it has something on it (#467), so it is drawn.
 *
 * There are no day *starts* here, only civil fields. A head is written from `year`/`month`/`day`
 * formatted in UTC — the board header's own trick — so the reading cannot drift by a day, and
 * this file never needs the DST arithmetic the time grid does.
 */
import { civilAt, civilDayNumber, civilKey, localDayNumber } from '@kairos/core';
import { compareGridEvents } from './month-grid';
import type { GridEvent } from './month-grid';
import { splitOverlays } from './overlays';
import type { OverlayDay } from './overlays';
import { tasksByDayNumber } from './tasks';
import type { GridTask } from './tasks';

/** One day of the list. Only days with at least one event or task are built. */
export interface AgendaDay<T extends GridEvent = GridEvent, K extends GridTask = GridTask> {
  /** Local civil date, `YYYY-MM-DD`, in the viewer's zone. */
  key: string;
  year: number;
  /** 1–12. */
  month: number;
  day: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /**
   * The person's own, all-day first, then by start — the month grid's order, because it is the
   * same question. An overlay's events are in `overlays`.
   */
  events: T[];
  /** Tasks due this day (#467), listed before its events, in `compareGridTasks`' order. */
  tasks: K[];
  /**
   * Each overlay's events this day (#470), one summary per overlay, after the person's own. A
   * day with only an overlay on it has something on it, so it is drawn.
   */
  overlays: OverlayDay<T>[];
}

export interface BuildAgendaOptions<T extends GridEvent, K extends GridTask = GridTask> {
  /** First local day listed, `YYYY-MM-DD` in `timeZone`. */
  from: string;
  /** How many consecutive local days the list covers. */
  dayCount: number;
  /** IANA zone the list is read in — the viewer's zone, not the event's. */
  timeZone: string;
  events?: readonly T[];
  /** Tasks to file under the day they are due on. One without a due is on no day. */
  tasks?: readonly K[];
}

/**
 * Build the list for a window of days.
 *
 * `endMs` is exclusive, so an event finishing at midnight belongs to the day before — but a
 * zero-length event still occupies its own day. An event spanning several days appears under
 * each of them: an agenda that showed a three-day conference only on the Monday would be hiding
 * it on the two days a reader is most likely to be checking.
 */
export function buildAgenda<T extends GridEvent, K extends GridTask = GridTask>(
  options: BuildAgendaOptions<T, K>,
): AgendaDay<T, K>[] {
  const { from, dayCount, timeZone, events = [], tasks = [] } = options;

  const [year, month, day] = from.split('-').map(Number) as [number, number, number];
  const firstDay = civilDayNumber(year, month, day);
  const lastDay = firstDay + dayCount - 1;

  const byDayNumber = new Map<number, T[]>();
  const dueByDay = tasksByDayNumber(tasks, timeZone);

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

  const days: AgendaDay<T, K>[] = [];

  for (let dayNumber = firstDay; dayNumber <= lastDay; dayNumber += 1) {
    const bucket = byDayNumber.get(dayNumber);
    const due = dueByDay.get(dayNumber);
    if (bucket === undefined && due === undefined) continue;

    const civil = civilAt(dayNumber);
    const { own, overlays } = splitOverlays(
      bucket === undefined ? [] : bucket.sort(compareGridEvents),
    );
    days.push({
      key: civilKey(civil.year, civil.month, civil.day),
      year: civil.year,
      month: civil.month,
      day: civil.day,
      weekday: civil.weekday,
      events: own,
      tasks: due ?? [],
      overlays,
    });
  }

  return days;
}

/**
 * Where a list opens (#654): the first day drawn on or after `from` — today, on the month that
 * holds it — or `'end'` when every day drawn is before it. `undefined` asks for the list's top.
 */
export function openingDay(
  days: readonly Pick<AgendaDay, 'key'>[],
  from: string | undefined,
): string | 'end' | undefined {
  if (from === undefined) return undefined;
  return days.find((day) => day.key >= from)?.key ?? 'end';
}

/**
 * Which of a day's events overlap another of the person's own, by id, with the title of the first
 * one each overlaps: what a row says as `overlaps Dentist` (FR-2). All-day events and an overlay's
 * are left out — neither books the time the person's own events clash over.
 */
export function overlapsWith<T extends GridEvent>(events: readonly T[]): Map<string, string> {
  const timed = events.filter((event) => !event.allDay && event.overlay === undefined);
  const found = new Map<string, string>();
  for (const event of timed) {
    const other = timed.find(
      (it) => it !== event && it.startMs < event.endMs && event.startMs < it.endMs,
    );
    if (other !== undefined) found.set(event.id, other.title);
  }
  return found;
}
