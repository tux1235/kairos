/**
 * The month grid: which local day each event belongs to, and which cells the month occupies.
 *
 * View logic, not domain logic — it owns layout decisions (a fixed six-week grid, ordering
 * inside a cell) and delegates every time-zone question to `@kairos/core`. Events arrive as
 * UTC instants plus the viewer's IANA zone; nothing here ever handles a naive local time.
 *
 * When P2 adds the day, week and agenda views, the day-bucketing half of this file is the
 * candidate for promotion into `packages/core` — that is Dev C's call, via an issue.
 */
import { instantToZoned } from '@kairos/core';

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
const MS_PER_DAY = 86_400_000;

/** Civil-date arithmetic only: no zone is involved, so UTC is just a convenient calendar. */
function civilKey(year: number, month: number, day: number): string {
  return (
    String(year).padStart(4, '0') +
    '-' +
    String(month).padStart(2, '0') +
    '-' +
    String(day).padStart(2, '0')
  );
}

function civilAt(dayNumber: number): { year: number; month: number; day: number; weekday: number } {
  const date = new Date(dayNumber * MS_PER_DAY);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    weekday: date.getUTCDay(),
  };
}

/** Days since the epoch for a civil date — the index the grid is built on. */
function civilDayNumber(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** The civil day an instant falls on, as seen in `timeZone`. */
function localDayNumber(instantMs: number, timeZone: string): number {
  const zoned = instantToZoned(instantMs, timeZone);
  return civilDayNumber(zoned.year, zoned.month, zoned.day);
}

function compareEvents(a: GridEvent, b: GridEvent): number {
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

  for (const cell of cells) cell.events.sort(compareEvents);

  const weeks: MonthDayCell[][] = [];
  for (let row = 0; row < CELLS / 7; row += 1) {
    weeks.push(cells.slice(row * 7, row * 7 + 7));
  }

  return { year, month, timeZone, weekStartsOn, weeks };
}
