/**
 * The month grid: which local day each event belongs to, and which cells the month occupies.
 *
 * View logic, not domain logic — it owns layout decisions (a fixed six-week grid, ordering
 * inside a cell) and delegates every time-zone question to `@kairos/core`. Events arrive as
 * UTC instants plus the viewer's IANA zone; nothing here ever handles a naive local time.
 *
 */
import { civilAt, civilDayNumber, civilKey, localDayNumber } from '@kairos/core';
import { splitOverlays } from './overlays';
import type { Overlay, OverlayDay } from './overlays';
import { tasksByDayNumber } from './tasks';
import type { GridTask } from './tasks';

/** An event as the views consume it: a UTC half-open interval plus display fields. */
export interface GridEvent {
  id: string;
  title: string;
  /** UTC instant, milliseconds. */
  startMs: number;
  /** UTC instant, milliseconds, exclusive. */
  endMs: number;
  allDay: boolean;
  /** The owning calendar's colour. Never the only signal — cells label their events too. */
  colour: string;
  /** The names it is filed under (FR-13). Said in every label and drawn where a view has room. */
  tags?: readonly string[];
  /**
   * This occurrence's own tasks (#467, ADR-022), drawn inside the event rather than beside it:
   * listed in a block with room for them, counted on one without, and nested under its agenda row.
   * They are not in any day's `tasks`, which are the standalone ones.
   */
  tasks?: readonly GridTask[];
  /**
   * The overlay it belongs to (D-3, #470), when it is somebody else's schedule rather than the
   * person's own: drawn as a track, summarised in a month cell and an agenda day, and never a
   * clash or busy time. Absent on the person's own events.
   */
  overlay?: Overlay;
}

export interface MonthDayCell {
  /** Local civil date, `YYYY-MM-DD`, in the viewer's zone. */
  key: string;
  year: number;
  /** 1–12. */
  month: number;
  day: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  inDisplayedMonth: boolean;
  /** The person's own events. An overlay's are in `overlays`. */
  events: GridEvent[];
  /** Tasks due this day (#467), in `compareGridTasks`' order. */
  tasks: GridTask[];
  /** Each overlay's events this day (#470), one summary per overlay, in `compareOverlays`' order. */
  overlays: OverlayDay[];
}

export interface MonthGrid {
  year: number;
  /** 1–12. */
  month: number;
  timeZone: string;
  weekStartsOn: WeekStart;
  /**
   * Six rows of seven. Always 42 cells, even when the month fits in five weeks: a constant
   * height keeps the month view from reflowing as the user pages through it (NFR-1).
   */
  weeks: MonthDayCell[][];
}

/** 0 = Sunday, 1 = Monday. The rest of the week is not a real-world calendar start. */
export type WeekStart = 0 | 1;

export interface BuildMonthGridOptions {
  year: number;
  /** 1–12. */
  month: number;
  /** IANA zone the grid is rendered in — the viewer's zone, not the event's. */
  timeZone: string;
  events?: readonly GridEvent[];
  /** Tasks to file under the day they are due on (#467). One without a due is on no day. */
  tasks?: readonly GridTask[];
  weekStartsOn?: WeekStart;
}

const CELLS = 42;

/**
 * The order events take inside one day: all-day first, then by start, then by title and id so a
 * morning of 09:00 meetings does not shuffle between renders.
 *
 * Exported because the agenda asks the same question of the same day, and two copies of this
 * would drift into two answers on two screens one tap apart.
 */
export function compareGridEvents(a: GridEvent, b: GridEvent): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  if (a.startMs !== b.startMs) return a.startMs - b.startMs;
  const byTitle = a.title.localeCompare(b.title);
  return byTitle !== 0 ? byTitle : a.id.localeCompare(b.id);
}

/**
 * Build the six-week grid for a month, with every event filed under each local day it touches.
 *
 * `endMs` is exclusive, so an event finishing at midnight belongs to the day before — but a
 * zero-length event still occupies its own day.
 */
export function buildMonthGrid(options: BuildMonthGridOptions): MonthGrid {
  const { year, month, timeZone, events = [], tasks = [], weekStartsOn = 1 } = options;

  const firstOfMonth = civilDayNumber(year, month, 1);
  const lead = (civilAt(firstOfMonth).weekday - weekStartsOn + 7) % 7;
  const firstCell = firstOfMonth - lead;

  const cells: MonthDayCell[] = [];
  const byDayNumber = new Map<number, MonthDayCell>();
  const dueByDay = tasksByDayNumber(tasks, timeZone);

  for (let index = 0; index < CELLS; index += 1) {
    const dayNumber = firstCell + index;
    const civil = civilAt(dayNumber);
    const cell: MonthDayCell = {
      key: civilKey(civil.year, civil.month, civil.day),
      year: civil.year,
      month: civil.month,
      day: civil.day,
      weekday: civil.weekday,
      inDisplayedMonth: civil.year === year && civil.month === month,
      events: [],
      tasks: dueByDay.get(dayNumber) ?? [],
      overlays: [],
    };
    cells.push(cell);
    byDayNumber.set(dayNumber, cell);
  }

  const lastCell = firstCell + CELLS - 1;

  for (const event of events) {
    const firstDay = localDayNumber(event.startMs, timeZone);
    // Half-open: step back a millisecond so an event ending at midnight stops on the day it
    // was still running. A zero-length event keeps its own start day.
    const lastDay = localDayNumber(Math.max(event.startMs, event.endMs - 1), timeZone);

    for (
      let dayNumber = Math.max(firstDay, firstCell);
      dayNumber <= Math.min(lastDay, lastCell);
      dayNumber += 1
    ) {
      byDayNumber.get(dayNumber)?.events.push(event);
    }
  }

  for (const cell of cells) {
    const { own, overlays } = splitOverlays(cell.events.sort(compareGridEvents));
    cell.events = own;
    cell.overlays = overlays;
  }

  const weeks: MonthDayCell[][] = [];
  for (let row = 0; row < CELLS / 7; row += 1) {
    weeks.push(cells.slice(row * 7, row * 7 + 7));
  }

  return { year, month, timeZone, weekStartsOn, weeks };
}

/**
 * The ISO 8601 week number a civil date falls in, `1`–`53`.
 *
 * ISO rather than any of the other numberings, because it is the one a European calendar means
 * by "week 37" and the one every other tool the user reads a week number in — a timetable, a
 * rota, a spreadsheet — is counting in. Its rule is that a week belongs to the year holding its
 * **Thursday**, which is why the first days of January can read `53` and the last days of
 * December can read `01`.
 *
 * The arithmetic is day numbers, not dates: no zone is involved, and none may be. A week number
 * is a property of the civil calendar the grid is already drawn in.
 */
export function isoWeekNumber(year: number, month: number, day: number): number {
  const dayNumber = civilDayNumber(year, month, day);
  // ISO counts Monday as 1 and Sunday as 7; `civilAt` counts Sunday as 0.
  const weekday = civilAt(dayNumber).weekday;
  const thursday = civilAt(dayNumber + 4 - (weekday === 0 ? 7 : weekday));
  const firstOfIsoYear = civilDayNumber(thursday.year, 1, 1);
  return (
    Math.floor((civilDayNumber(thursday.year, thursday.month, thursday.day) - firstOfIsoYear) / 7) +
    1
  );
}

/**
 * Which cell of a row is its Monday — the day whose ISO week number the whole row carries.
 *
 * A row is seven consecutive days, so exactly one of them is a Monday, and it is at a fixed
 * index: the row that starts on Monday has it first, the row that starts on Sunday has it
 * second. Taking the row's *first* cell instead would number a Sunday-start grid a week early
 * for every row, because that Sunday belongs to the ISO week that has just ended.
 */
export function mondayIndex(weekStartsOn: WeekStart): number {
  return (1 - weekStartsOn + 7) % 7;
}
