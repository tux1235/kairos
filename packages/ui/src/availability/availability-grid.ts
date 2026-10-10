/**
 * The availability link's grid (#468, D-2): which slots a respondent is offered, where each one
 * sits on the screen, and the bitmap a response travels in.
 *
 * **A slot is a fixed run of real minutes from the horizon's start** — slot `i` begins at
 * `horizon.start + i × slotMinutes` — so its index means the same instant to the respondent, the
 * API and the solver, whatever zone each reads it in. The coordinator's daily window is read in
 * the job's zone (as `opening_hours` is); a slot is offered only if it lies wholly inside it.
 *
 * **The grid is drawn in the viewer's zone.** A respondent abroad marks their own hours, and a
 * window can fall across their midnight, so rows are every viewer-local time any offered slot
 * starts at and columns are every viewer-local day that holds one. Cells are keyed by local
 * minute-of-day, so the hour repeated on a fall-back night lands both of its slots in one cell
 * (marking it marks both), and the hour skipped in spring is simply a blank cell.
 *
 * View logic, not domain logic: every zone question goes to `@kairos/core`.
 */
import { civilAt, civilDayNumber, civilKey, instantToZoned } from '@kairos/core';
import type { WeekStart } from '../calendar/month-grid';

/** What the link's token lookup returns (#457), as this grid reads it. */
export interface AvailabilityLink {
  jobName: string;
  /** UTC instants and the job's zone, as `solver.schema.json`'s `Horizon`. */
  horizon: { start: string; end: string; tz: string };
  /** `HH:MM` in the job's zone, `[start, end)`; `end` may be `24:00`. */
  window: { start: string; end: string };
  slotMinutes: number;
}

/** One target on the grid. Usually one slot; two on a fall-back night's repeated hour. */
export interface AvailabilityCell {
  slots: number[];
  /** The slot has already begun: nothing can be scheduled there, so it isn't offered. */
  past: boolean;
}

export interface AvailabilityDay {
  dayNumber: number;
  /** `YYYY-MM-DD` in the viewer's zone. */
  key: string;
  /** Keyed by viewer-local minute-of-day. */
  cells: Map<number, AvailabilityCell>;
}

export interface AvailabilityWeek {
  /** Only the days that hold an offered slot, in order. */
  days: AvailabilityDay[];
}

export interface AvailabilityLayout {
  /** Slots in the whole horizon — the bitmap's length in bits. */
  slotCount: number;
  slotMinutes: number;
  /** Every viewer-local minute-of-day a row starts at, across the horizon, ascending. */
  rows: number[];
  weeks: AvailabilityWeek[];
}

const MS_PER_MINUTE = 60_000;

function minuteOfDay(clock: string): number {
  const [hour, minute] = clock.split(':').map(Number);
  return hour! * 60 + minute!;
}

export function layoutAvailability(
  link: AvailabilityLink,
  viewerTimeZone: string,
  weekStartsOn: WeekStart,
  nowMs: number,
): AvailabilityLayout {
  const start = Date.parse(link.horizon.start);
  const slotMs = link.slotMinutes * MS_PER_MINUTE;
  const slotCount = Math.floor((Date.parse(link.horizon.end) - start) / slotMs);
  const windowStart = minuteOfDay(link.window.start);
  const windowEnd = minuteOfDay(link.window.end);

  const days = new Map<number, AvailabilityDay>();
  const rows = new Set<number>();
  for (let index = 0; index < slotCount; index++) {
    const at = start + index * slotMs;
    const job = instantToZoned(at, link.horizon.tz);
    const jobMinute = job.hour * 60 + job.minute;
    if (jobMinute < windowStart || jobMinute + link.slotMinutes > windowEnd) continue;

    const seen = instantToZoned(at, viewerTimeZone);
    const dayNumber = civilDayNumber(seen.year, seen.month, seen.day);
    const minute = seen.hour * 60 + seen.minute;
    let day = days.get(dayNumber);
    if (!day) {
      day = { dayNumber, key: civilKey(seen.year, seen.month, seen.day), cells: new Map() };
      days.set(dayNumber, day);
    }
    const cell = day.cells.get(minute);
    if (cell) cell.slots.push(index);
    else day.cells.set(minute, { slots: [index], past: at < nowMs });
    rows.add(minute);
  }

  const weeks: AvailabilityWeek[] = [];
  let weekOf: number | undefined;
  for (const day of [...days.values()].sort((a, b) => a.dayNumber - b.dayNumber)) {
    const back = (civilAt(day.dayNumber).weekday - weekStartsOn + 7) % 7;
    const first = day.dayNumber - back;
    if (first !== weekOf) {
      weeks.push({ days: [] });
      weekOf = first;
    }
    weeks.at(-1)!.days.push(day);
  }

  return { slotCount, slotMinutes: link.slotMinutes, rows: [...rows].sort((a, b) => a - b), weeks };
}

/** `slots` on the wire: bit `i` is slot `i`, most significant bit first, 1 = busy, base64. */
export function encodeSlots(busy: ReadonlySet<number>, slotCount: number): string {
  const bytes = new Uint8Array(Math.ceil(slotCount / 8));
  for (const index of busy) {
    if (index < slotCount) bytes[index >> 3]! |= 0x80 >> (index & 7);
  }
  return btoa(String.fromCharCode(...bytes));
}

export function decodeSlots(bitmap: string, slotCount: number): Set<number> {
  const raw = atob(bitmap);
  const busy = new Set<number>();
  for (let index = 0; index < slotCount && index >> 3 < raw.length; index++) {
    if (raw.charCodeAt(index >> 3) & (0x80 >> (index & 7))) busy.add(index);
  }
  return busy;
}

function isBusy(busy: ReadonlySet<number>, cell: AvailabilityCell): boolean {
  return cell.slots.every((slot) => busy.has(slot));
}

/** Sets a cell to busy or free, returning the same set when nothing changes. */
export function paintCell(
  busy: ReadonlySet<number>,
  cell: AvailabilityCell,
  toBusy: boolean,
): ReadonlySet<number> {
  const already = toBusy
    ? cell.slots.every((slot) => busy.has(slot))
    : !cell.slots.some((slot) => busy.has(slot));
  if (already) return busy;
  const next = new Set(busy);
  for (const slot of cell.slots) {
    if (toBusy) next.add(slot);
    else next.delete(slot);
  }
  return next;
}

export function toggleCell(busy: ReadonlySet<number>, cell: AvailabilityCell): ReadonlySet<number> {
  return paintCell(busy, cell, !isBusy(busy, cell));
}

/** The day's header: all of its open cells busy, or, once they all are, all of them free. */
export function toggleDay(busy: ReadonlySet<number>, day: AvailabilityDay): ReadonlySet<number> {
  const open = [...day.cells.values()].filter((cell) => !cell.past);
  const toBusy = !open.every((cell) => isBusy(busy, cell));
  return open.reduce((next, cell) => paintCell(next, cell, toBusy), busy);
}

/** Whether every open cell of a day is busy — what its header reads as. */
export function isDayBusy(busy: ReadonlySet<number>, day: AvailabilityDay): boolean {
  const open = [...day.cells.values()].filter((cell) => !cell.past);
  return open.length > 0 && open.every((cell) => isBusy(busy, cell));
}

export function isCellBusy(busy: ReadonlySet<number>, cell: AvailabilityCell): boolean {
  return isBusy(busy, cell);
}

/**
 * What a respondent can mark a slot (#383): busy, or a time they'd rather not have. A slot holds
 * one mark at most, as the server reads them (busy wins where both are set).
 */
export type Mark = 'busy' | 'avoid';

export interface Marks {
  busy: ReadonlySet<number>;
  avoid: ReadonlySet<number>;
}

const OTHER: Record<Mark, Mark> = { busy: 'avoid', avoid: 'busy' };

/**
 * Sets a cell to `mark`, taking the other mark off it, or clears `mark` from it. The same marks
 * come back when nothing changes, which is how a drag knows to send nothing.
 */
export function markCell(marks: Marks, cell: AvailabilityCell, mark: Mark, on: boolean): Marks {
  const own = paintCell(marks[mark], cell, on);
  const other = on ? paintCell(marks[OTHER[mark]], cell, false) : marks[OTHER[mark]];
  if (own === marks[mark] && other === marks[OTHER[mark]]) return marks;
  return { [mark]: own, [OTHER[mark]]: other } as unknown as Marks;
}

export function toggleMarkCell(marks: Marks, cell: AvailabilityCell, mark: Mark): Marks {
  return markCell(marks, cell, mark, !isBusy(marks[mark], cell));
}

/** The day's header for `mark`: all of its open cells, or, once they all are, none. */
export function toggleMarkDay(marks: Marks, day: AvailabilityDay, mark: Mark): Marks {
  const open = [...day.cells.values()].filter((cell) => !cell.past);
  const on = !open.every((cell) => isBusy(marks[mark], cell));
  return open.reduce((next, cell) => markCell(next, cell, mark, on), marks);
}

/** Busy time the respondent marked inside the window, for the sentence after sending. */
export function busySummary(
  busy: ReadonlySet<number>,
  layout: AvailabilityLayout,
): { minutes: number; days: number } {
  let slots = 0;
  let days = 0;
  for (const week of layout.weeks) {
    for (const day of week.days) {
      let onDay = 0;
      for (const cell of day.cells.values()) onDay += cell.slots.filter((s) => busy.has(s)).length;
      slots += onDay;
      if (onDay > 0) days++;
    }
  }
  return { minutes: slots * layout.slotMinutes, days };
}
