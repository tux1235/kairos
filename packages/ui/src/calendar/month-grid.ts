/**
 * The month grid: which local day each event belongs to, and which cells the month occupies.
 *
 * View logic, not domain logic — it owns layout decisions (a fixed six-week grid, ordering
 * inside a cell) and delegates every time-zone question to `@kairos/core`. Events arrive as
 * UTC instants plus the viewer's IANA zone; nothing here ever handles a naive local time.
 *
 */
import { civilAt, civilDayNumber, civilKey, localDayNumber } from '@kairos/core';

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
  events: GridEvent[];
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
  const { year, month, timeZone, events = [], weekStartsOn = 1 } = options;

  const firstOfMonth = civilDayNumber(year, month, 1);
  const lead = (civilAt(firstOfMonth).weekday - weekStartsOn + 7) % 7;
  const firstCell = firstOfMonth - lead;

  const cells: MonthDayCell[] = [];
  const byDayNumber = new Map<number, MonthDayCell>();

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

  for (const cell of cells) cell.events.sort(compareGridEvents);

  const weeks: MonthDayCell[][] = [];
  for (let row = 0; row < CELLS / 7; row += 1) {
    weeks.push(cells.slice(row * 7, row * 7 + 7));
  }

  return { year, month, timeZone, weekStartsOn, weeks };
}
