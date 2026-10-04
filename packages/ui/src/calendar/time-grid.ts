/**
 * The time grid behind the day, three-day and week views: hour rows, event geometry and
 * overlap resolution for a run of consecutive local days.
 *
 * View logic, not domain logic — the same seam `month-grid.ts` sits on. Events arrive as UTC
 * instants plus the viewer's IANA zone and every zone question goes to `@kairos/core`; nothing
 * here handles a naive local time.
 *
 * **Everything is measured in minutes elapsed since the column's own local midnight**, never in
 * clock arithmetic. That single choice is what makes the grid survive DST: a spring-forward day
 * really is 1380 minutes tall and really has 23 hour rows, and an event booked 01:00–04:00 on
 * that day really is two hours long while still starting on the 01:00 row and ending on the
 * 04:00 row. Rows and events share one scale, so they cannot drift apart.
 *
 * Hour rows step by one *real* hour. In the whole-hour-offset zones that is every hour label,
 * with the skipped hour absent and the repeated hour drawn twice. In a zone whose transition is
 * not a whole hour (Lord Howe's 30 minutes) each row is still one real hour, labelled with the
 * hour in force when it starts.
 *
 * The caller supplies the first day: a week view decides for itself where its week begins.
 */
import {
  civilAt,
  civilDayNumber,
  civilKey,
  instantToZoned,
  localDayNumber,
  zonedToInstant,
} from '@kairos/core';
import type { GridEvent, WeekStart } from './month-grid';
import { compareOverlays } from './overlays';
import type { Overlay } from './overlays';
import { tasksByDayNumber } from './tasks';
import type { GridTask } from './tasks';

export type { GridEvent };

/** One hour line in a column, positioned on the same minute scale as the events. */
export interface TimeGridHourRow {
  /** The local hour showing when the row begins. Not unique across a fall-back day. */
  hour: number;
  /** Minutes from the column's local midnight. */
  offsetMinute: number;
}

/** An event as it sits in one column, already clipped to that column's day. */
export interface TimeGridPlacement {
  event: GridEvent;
  /** Minutes from local midnight, clamped to the column. */
  startMinute: number;
  /** Minutes from local midnight, clamped to the column. Equals `startMinute` if zero-length. */
  endMinute: number;
  /** The event was already running when this day began. */
  continuesBefore: boolean;
  /** The event is still running when this day ends. */
  continuesAfter: boolean;
  /** 0-based lane within the overlap cluster — the horizontal slot to draw in. */
  column: number;
  /** Lanes in this placement's cluster: the divisor for its width. */
  columnCount: number;
}

export interface TimeGridColumn {
  /** Local civil date, `YYYY-MM-DD`, in the viewer's zone. */
  key: string;
  year: number;
  /** 1–12. */
  month: number;
  day: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** UTC instant of this day's local midnight. */
  startMs: number;
  /** UTC instant of the next local midnight, exclusive. */
  endMs: number;
  /** 1440 on an ordinary day; 1380 or 1500 across a DST transition. */
  lengthMinutes: number;
  hours: TimeGridHourRow[];
  /** All-day events touching this day, in the band above the timed area. */
  allDay: GridEvent[];
  /**
   * Tasks due this day (#467), in the same band: a task is a point in time and never takes space
   * on the grid. Date-only first, then timed ones by time (`compareGridTasks`).
   */
  tasks: GridTask[];
  /** The person's own timed events. An overlay's are in `tracks`; its all-day ones in `allDay`. */
  timed: TimeGridPlacement[];
  /**
   * Each track's timed events this day (D-3, #470), index for index with `TimeGrid.tracks` — an
   * empty list where the overlay has nothing today, so a lane keeps its place across the columns.
   * Laid out against each other within the track only: a lesson never narrows the person's own.
   */
  tracks: TimeGridPlacement[][];
}

export interface TimeGrid {
  timeZone: string;
  columns: TimeGridColumn[];
  /**
   * The overlays with a timed event somewhere in these days, in `compareOverlays`' order: one
   * lane each, in every column. An overlay of only all-day events (the holidays) takes no lane.
   */
  tracks: Overlay[];
}

export interface BuildTimeGridOptions {
  /** First local day shown, `YYYY-MM-DD` in `timeZone`. */
  start: string;
  /** 1 for the day view, 3 for three-day, 7 for the week. */
  dayCount: number;
  /** IANA zone the grid is rendered in — the viewer's zone, not the event's. */
  timeZone: string;
  events?: readonly GridEvent[];
  /** Tasks to file under the day they are due on (#467). One without a due is on no day. */
  tasks?: readonly GridTask[];
}

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const CIVIL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The instant a civil day begins in `timeZone`.
 *
 * In the handful of zones that spring forward at midnight, 00:00 does not exist; `compatible`
 * disambiguation lands on 01:00, which is genuinely when that day starts.
 */
function startOfDay(dayNumber: number, timeZone: string): number {
  const civil = civilAt(dayNumber);
  return zonedToInstant(
    { year: civil.year, month: civil.month, day: civil.day, hour: 0, minute: 0, second: 0 },
    timeZone,
  );
}

function hourRows(startMs: number, endMs: number, timeZone: string): TimeGridHourRow[] {
  const rows: TimeGridHourRow[] = [];
  for (let instant = startMs; instant < endMs; instant += MS_PER_HOUR) {
    rows.push({
      hour: instantToZoned(instant, timeZone).hour,
      offsetMinute: (instant - startMs) / MS_PER_MINUTE,
    });
  }
  return rows;
}

function compareEvents(a: GridEvent, b: GridEvent): number {
  if (a.startMs !== b.startMs) return a.startMs - b.startMs;
  const byTitle = a.title.localeCompare(b.title);
  return byTitle !== 0 ? byTitle : a.id.localeCompare(b.id);
}

/**
 * Assign each placement a lane, in place.
 *
 * Placements arrive sorted by start. A *cluster* is a run of transitively overlapping events;
 * it ends the moment one starts at or after everything before it has finished. Within a cluster
 * each event takes the first lane free at its start time, and every member is then told the
 * cluster's total lane count so they all divide the column the same way — otherwise two events
 * side by side would be drawn at different widths.
 *
 * Touching edges do not overlap: a 09:00–10:00 and a 10:00–11:00 meeting each keep full width,
 * and so does a zero-length event sitting on another's boundary.
 */
function assignLanes(placements: TimeGridPlacement[]): void {
  let clusterFrom = 0;
  let clusterEnd = -Infinity;
  let laneEnds: number[] = [];

  const closeCluster = (until: number): void => {
    for (let index = clusterFrom; index < until; index += 1) {
      (placements[index] as TimeGridPlacement).columnCount = laneEnds.length;
    }
  };

  placements.forEach((placement, index) => {
    if (placement.startMinute >= clusterEnd) {
      closeCluster(index);
      clusterFrom = index;
      laneEnds = [];
    }

    let lane = laneEnds.findIndex((end) => end <= placement.startMinute);
    if (lane === -1) lane = laneEnds.length;

    laneEnds[lane] = placement.endMinute;
    placement.column = lane;
    clusterEnd = Math.max(clusterEnd, placement.endMinute);
  });

  closeCluster(placements.length);
}

/**
 * Build the columns for `dayCount` consecutive local days, with every event clipped into each
 * day it touches and laid out against the others sharing that day.
 *
 * `endMs` is exclusive, so an event finishing at midnight belongs to the day before — but a
 * zero-length event still occupies its own day.
 */
export function buildTimeGrid(options: BuildTimeGridOptions): TimeGrid {
  const { start, dayCount, timeZone, events = [], tasks = [] } = options;

  const parsed = CIVIL_DATE.exec(start);
  if (!parsed) throw new RangeError(`Grid start must be a YYYY-MM-DD civil date, got: ${start}`);
  if (!Number.isInteger(dayCount) || dayCount < 1) {
    throw new RangeError(`Grid dayCount must be a whole number of days from 1, got: ${dayCount}`);
  }

  const firstDay = civilDayNumber(Number(parsed[1]), Number(parsed[2]), Number(parsed[3]));
  const lastDay = firstDay + dayCount - 1;

  const columns: TimeGridColumn[] = [];
  const byDayNumber = new Map<number, TimeGridColumn>();
  const dueByDay = tasksByDayNumber(tasks, timeZone);
  // One midnight is the next column's start, so each is resolved once and reused.
  let dayStart = startOfDay(firstDay, timeZone);

  for (let index = 0; index < dayCount; index += 1) {
    const dayNumber = firstDay + index;
    const civil = civilAt(dayNumber);
    const dayEnd = startOfDay(dayNumber + 1, timeZone);

    const column: TimeGridColumn = {
      key: civilKey(civil.year, civil.month, civil.day),
      year: civil.year,
      month: civil.month,
      day: civil.day,
      weekday: civil.weekday,
      startMs: dayStart,
      endMs: dayEnd,
      lengthMinutes: (dayEnd - dayStart) / MS_PER_MINUTE,
      hours: hourRows(dayStart, dayEnd, timeZone),
      allDay: [],
      tasks: dueByDay.get(dayNumber) ?? [],
      timed: [],
      tracks: [],
    };

    columns.push(column);
    byDayNumber.set(dayNumber, column);
    dayStart = dayEnd;
  }

  // Each column's track placements by overlay, until the lanes are known.
  const tracked = new Map<TimeGridColumn, Map<string, TimeGridPlacement[]>>();
  const overlays = new Map<string, Overlay>();

  for (const event of [...events].sort(compareEvents)) {
    const from = localDayNumber(event.startMs, timeZone);
    // Half-open: step back a millisecond so an event ending at midnight stops on the day it was
    // still running. A zero-length event keeps its own start day.
    const to = localDayNumber(Math.max(event.startMs, event.endMs - 1), timeZone);

    for (
      let dayNumber = Math.max(from, firstDay);
      dayNumber <= Math.min(to, lastDay);
      dayNumber += 1
    ) {
      const column = byDayNumber.get(dayNumber);
      if (!column) continue;

      if (event.allDay) {
        column.allDay.push(event);
        continue;
      }

      const placement: TimeGridPlacement = {
        event,
        startMinute: Math.max(0, (event.startMs - column.startMs) / MS_PER_MINUTE),
        endMinute: Math.min(column.lengthMinutes, (event.endMs - column.startMs) / MS_PER_MINUTE),
        continuesBefore: event.startMs < column.startMs,
        continuesAfter: event.endMs > column.endMs,
        column: 0,
        columnCount: 1,
      };

      if (event.overlay === undefined) {
        column.timed.push(placement);
        continue;
      }
      overlays.set(event.overlay.id, event.overlay);
      const byOverlay = tracked.get(column) ?? new Map<string, TimeGridPlacement[]>();
      tracked.set(column, byOverlay);
      byOverlay.set(event.overlay.id, [...(byOverlay.get(event.overlay.id) ?? []), placement]);
    }
  }

  const tracks = [...overlays.values()].sort(compareOverlays);

  for (const column of columns) {
    // The person's own all-day events first, then the overlays' — context after commitment.
    column.allDay.sort((a, b) => Number(a.overlay !== undefined) - Number(b.overlay !== undefined));
    assignLanes(column.timed);
    column.tracks = tracks.map((track) => tracked.get(column)?.get(track.id) ?? []);
    for (const placements of column.tracks) assignLanes(placements);
  }

  return { timeZone, columns, tracks };
}

/**
 * The civil date the week containing `key` begins on, in the same `YYYY-MM-DD` form
 * `buildTimeGrid` takes as its `start`.
 *
 * The grid deliberately does not align to a week — the day and three-day views have no week to
 * align to, so the caller picks the first day. A week view is the caller that has to derive one,
 * and this is the derivation; `buildMonthGrid`'s `weekStartsOn` is the same rule and the same
 * two permitted values.
 */
export function startOfWeekKey(key: string, weekStartsOn: WeekStart): string {
  const parsed = CIVIL_DATE.exec(key);
  if (!parsed) throw new RangeError(`Week start must be a YYYY-MM-DD civil date, got: ${key}`);

  const dayNumber = civilDayNumber(Number(parsed[1]), Number(parsed[2]), Number(parsed[3]));
  const { weekday } = civilAt(dayNumber);
  const back = (weekday - weekStartsOn + 7) % 7;
  const civil = civilAt(dayNumber - back);
  return civilKey(civil.year, civil.month, civil.day);
}

/** A stretch of a day with nothing booked in it, on the column's own minute scale. */
export interface SlackInterval {
  startMinute: number;
  endMinute: number;
}

/**
 * The gaps *between* the day's appointments — the free time that holds them apart.
 *
 * Between, and not before the first or after the last, deliberately: a cord runs from one member
 * to another, and the hours either side of the day's bookings are not held by anything. Drawing
 * them would also put a line down the whole night of every empty column, which is a lot of ink
 * for "nothing is happening".
 *
 * Overlapping appointments are merged first, so a gap is a gap in the day rather than a gap
 * between two entries in a list that happen to be adjacent.
 */
export function slackIntervals(placements: readonly TimeGridPlacement[]): SlackInterval[] {
  if (placements.length < 2) return [];

  const spans = [...placements]
    .map((placement) => ({ start: placement.startMinute, end: placement.endMinute }))
    .sort((a, b) => a.start - b.start);

  const slack: SlackInterval[] = [];
  let reach = (spans[0] as { end: number }).end;

  for (const span of spans.slice(1)) {
    if (span.start > reach) slack.push({ startMinute: reach, endMinute: span.start });
    reach = Math.max(reach, span.end);
  }

  return slack;
}
