/**
 * The year grid: twelve mini-months, each reduced to what a cell four millimetres wide can say.
 *
 * View logic on the same seam as `month-grid.ts`, and built *from* it — every time-zone question
 * is answered once, in one place, rather than a second time at a coarser grain.
 *
 * A cell here carries a day number and a single flag, not a list of events. At three columns on a
 * 390dp phone a month is about 118dp wide and a cell about 17dp; nothing legible fits in it
 * except the number. Keeping the reduction in the builder is also what keeps the year cheap to
 * draw — 504 cells of four fields rather than 504 arrays of event objects (NFR-1).
 */
import { buildMonthGrid } from './month-grid';
import type { GridEvent, WeekStart } from './month-grid';

/** One day of a mini-month. */
export interface YearDayCell {
  /** Local civil date, `YYYY-MM-DD`, in the viewer's zone. */
  key: string;
  day: number;
  inDisplayedMonth: boolean;
  /** Anything at all on this local day. How much is a question for the month view. */
  hasEvents: boolean;
}

export interface YearMonth {
  /** 1–12. */
  month: number;
  /** Six rows of seven — the month grid's own shape, so a year is twelve of the same object. */
  weeks: YearDayCell[][];
}

export interface YearGrid {
  year: number;
  timeZone: string;
  weekStartsOn: WeekStart;
  months: YearMonth[];
}

export interface BuildYearGridOptions {
  year: number;
  /** IANA zone the year is read in — the viewer's zone, not the event's. */
  timeZone: string;
  events?: readonly GridEvent[];
  weekStartsOn?: WeekStart;
}

const MONTHS = 12;

/** Build the twelve mini-months of a year, each day marked for whether anything is on it. */
export function buildYearGrid(options: BuildYearGridOptions): YearGrid {
  const { year, timeZone, events = [], weekStartsOn = 1 } = options;

  const months: YearMonth[] = [];

  for (let month = 1; month <= MONTHS; month += 1) {
    const grid = buildMonthGrid({ year, month, timeZone, events, weekStartsOn });
    months.push({
      month,
      weeks: grid.weeks.map((week) =>
        week.map((cell) => ({
          key: cell.key,
          day: cell.day,
          inDisplayedMonth: cell.inDisplayedMonth,
          hasEvents: cell.events.length > 0,
        })),
      ),
    });
  }

  return { year, timeZone, weekStartsOn, months };
}
