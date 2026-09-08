/**
 * The working day (FR-15): when a person's hours start and when they end.
 *
 * Pure, and separate from the sheet that sets it for the same reason `wheel-options.ts` is
 * separate from the wheel — what can be wrong here is an interval, and an interval is
 * answerable without a screen.
 *
 * **Whole hours, and no zone.** A working day does not begin at 09:07, so a minute column would
 * be a column of fifty-nine wrong answers; and these are civil hours in whatever zone the board
 * is drawn in, exactly like the wheels' hour column. Turning one into an instant is the caller's
 * job, against the day it is placing an event on.
 */
import { clockFormat } from './clock';

export interface WorkingHours {
  /** 0–22, local civil hour. */
  startHour: number;
  /** 1–23, local civil hour, and always after `startHour`. */
  endHour: number;
}

/** 09:00 to 17:00 — the hours the board's New button used as a bare constant until now. */
export const DEFAULT_WORKING_HOURS: WorkingHours = { startHour: 9, endHour: 17 };

/** The first hour a working day may start on, and the last. A day needs an hour left in it. */
const FIRST_START = 0;
const LAST_START = 22;
const FIRST_END = 1;
const LAST_END = 23;

/**
 * Move the start, carrying the end with it when the two would cross.
 *
 * The same rule the date wheel uses when a shorter month arrives under a 31st: the value that
 * would become impossible moves rather than being refused, so the wheel can never be left
 * resting on an interval that does not exist. A day that ends before it starts is that interval.
 */
export function setWorkingStart(hours: WorkingHours, startHour: number): WorkingHours {
  const start = clamp(startHour, FIRST_START, LAST_START);
  return { startHour: start, endHour: Math.max(hours.endHour, start + 1) };
}

/** Move the end, carrying the start back with it when the two would cross. */
export function setWorkingEnd(hours: WorkingHours, endHour: number): WorkingHours {
  const end = clamp(endHour, FIRST_END, LAST_END);
  return { startHour: Math.min(hours.startHour, end - 1), endHour: end };
}

/**
 * A stored or hand-edited pair, made into an interval that exists.
 *
 * Checked rather than trusted, like `parseStoredEvents`: this is the shape that comes back off a
 * device, and a `startHour` of `25` does not fail here — it fails as a New button that opens an
 * editor on a day that has no such hour.
 */
export function clampWorkingHours(hours: WorkingHours): WorkingHours {
  return setWorkingEnd(setWorkingStart(DEFAULT_WORKING_HOURS, hours.startHour), hours.endHour);
}

/**
 * The reading: `09:00 – 17:00`.
 *
 * Through `clockFormat` rather than by concatenating digits, so the working day is written in
 * the same clock as every other time in the product (The One Clock Rule) and the locale still
 * chooses the separator. The hours are civil and carry no zone, so they are formatted against a
 * fixed UTC day — any other zone would move them.
 */
export function formatWorkingHours(hours: WorkingHours, locale?: string): string {
  const clock = clockFormat(locale, 'UTC');
  return clock.format(hourOfDay(hours.startHour)) + ' – ' + clock.format(hourOfDay(hours.endHour));
}

/** An arbitrary UTC day at that hour, used only to make `Intl` write a clock reading. */
function hourOfDay(hour: number): Date {
  return new Date(Date.UTC(2021, 0, 1, hour));
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(Math.trunc(value), low), high);
}
