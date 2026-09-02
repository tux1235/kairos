/**
 * Civil-date arithmetic: day-number indexing for the proleptic Gregorian calendar, with no time
 * zone involved — UTC is used only as a convenient calendar, never as wall-clock time.
 *
 * Promoted from `packages/ui`, which had it duplicated verbatim between the month grid and the
 * time grid (CLAUDE.md §1: view logic belongs to Dev A, but this piece of it was never view
 * logic — it's the same day-bucketing arithmetic either grid needs to turn a UTC instant into
 * "which local day is this").
 */
import { instantToZoned } from './timezone.js';

const MS_PER_DAY = 86_400_000;

export interface CivilDay {
  year: number;
  /** 1–12. */
  month: number;
  day: number;
  /** 0 = Sunday .. 6 = Saturday. */
  weekday: number;
}

/** `YYYY-MM-DD`. */
export function civilKey(year: number, month: number, day: number): string {
  return (
    String(year).padStart(4, '0') +
    '-' +
    String(month).padStart(2, '0') +
    '-' +
    String(day).padStart(2, '0')
  );
}

/** Days since the epoch for a civil date — the index day-bucketing grids are built on. */
export function civilDayNumber(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** The civil date `dayNumber` days since the epoch. */
export function civilAt(dayNumber: number): CivilDay {
  const date = new Date(dayNumber * MS_PER_DAY);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    weekday: date.getUTCDay(),
  };
}

/** The civil day an instant falls on, as seen in `timeZone`. */
export function localDayNumber(instantMs: number, timeZone: string): number {
  const zoned = instantToZoned(instantMs, timeZone);
  return civilDayNumber(zoned.year, zoned.month, zoned.day);
}
