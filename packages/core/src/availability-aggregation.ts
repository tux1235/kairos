/**
 * Availability aggregation (#462, D-2): what people give us, turned into a Schedule Job
 * participant's busy time (`solver.schema.json`'s `Participant.busy`).
 *
 * Two sources, either or both for one person: an availability link response (#457), a bitmap
 * over a slot grid, and shared free/busy (#458), busy intervals. A moment is busy when any
 * source says so.
 *
 * **The slot grid is agreed on #457.** Slot `i` begins at `startMs + i × slotMinutes` real
 * minutes, so an index means the same instant in every zone, across a DST change too. Only
 * whole slots count; a ragged tail of the horizon is no slot. The coordinator's daily window is
 * read in the job's zone, and a slot is offered only when it lies wholly inside it by wall
 * clock: its start's minute-of-day is at or after the window's start, and that minute plus
 * `slotMinutes` is at or before the window's end. `@kairos/ui`'s grid (#468) offers by the same
 * rule; the two must agree, or a respondent's answer is ignored or unoffered time counts free.
 *
 * **Time the grid never offered is closed for everyone**, whoever answered and however: outside
 * the window and the ragged tail. Bits for unoffered slots mean nothing and are ignored.
 *
 * Intervals are half-open UTC milliseconds, as in `availability.ts`.
 */
import { computeFreeIntervals, unionIntervals } from './availability.js';
import type { FreeBusyRange, Interval } from './availability.js';
import { instantToZoned } from './timezone.js';

export interface SlotGrid {
  /** UTC instant, milliseconds: the horizon's start, where slot 0 begins. */
  startMs: number;
  /** UTC instant, milliseconds, exclusive: the horizon's end. */
  endMs: number;
  /** IANA zone the window is read in: the horizon's `tz`. */
  timeZone: string;
  slotMinutes: number;
  /** `HH:MM` in `timeZone`, `[start, end)`; `end` may be `24:00`. Omitted: the whole day. */
  window?: { start: string; end: string };
}

/** One person's sources. */
export interface AvailabilitySources {
  id: string;
  /** Link responses, each a `slots` bitmap on the grid. */
  responses?: readonly string[];
  /** Shared free/busy: busy intervals in any order; they may overlap or overrun the horizon. */
  freeBusy?: readonly Interval[];
}

export interface AggregatedParticipant {
  id: string;
  /** Sorted, merged, inside the horizon; always includes the grid's closed time. */
  busy: Interval[];
  /**
   * False when the person gave nothing — no response and no shared free/busy — so they count
   * as free throughout the window and the coordinator can be told who hasn't answered.
   * Shared free/busy with nothing busy in it is an answer.
   */
  answered: boolean;
}

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 24 * 60;
const CLOCK = /^(\d{2}):(\d{2})$/;

function clockMinutes(clock: string): number {
  const match = CLOCK.exec(clock);
  const minutes = match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  if (!match || Number(match[2]) > 59 || minutes > MINUTES_PER_DAY) {
    throw new RangeError(`Window time must be HH:MM up to 24:00, got "${clock}"`);
  }
  return minutes;
}

interface CheckedGrid {
  count: number;
  slotMs: number;
  range: FreeBusyRange;
  windowStart: number;
  windowEnd: number;
}

function check(grid: SlotGrid): CheckedGrid {
  if (!(grid.endMs > grid.startMs)) {
    throw new RangeError(`Grid must have endMs > startMs, got ${grid.startMs}..${grid.endMs}`);
  }
  if (!Number.isInteger(grid.slotMinutes) || grid.slotMinutes <= 0) {
    throw new RangeError(`slotMinutes must be a positive integer, got ${grid.slotMinutes}`);
  }
  let windowStart = 0;
  let windowEnd = MINUTES_PER_DAY;
  if (grid.window) {
    windowStart = clockMinutes(grid.window.start);
    windowEnd = clockMinutes(grid.window.end);
    if (!(windowStart < windowEnd)) {
      throw new RangeError(
        `Window must start before it ends, got ${grid.window.start}–${grid.window.end}`,
      );
    }
  }
  const slotMs = grid.slotMinutes * MS_PER_MINUTE;
  return {
    count: Math.floor((grid.endMs - grid.startMs) / slotMs),
    slotMs,
    range: { rangeStart: grid.startMs, rangeEnd: grid.endMs },
    windowStart,
    windowEnd,
  };
}

function offered(grid: SlotGrid, checked: CheckedGrid, index: number): boolean {
  if (!grid.window) return true;
  const wall = instantToZoned(grid.startMs + index * checked.slotMs, grid.timeZone);
  const minute = wall.hour * 60 + wall.minute;
  return minute >= checked.windowStart && minute + grid.slotMinutes <= checked.windowEnd;
}

/** Whole slots in the horizon: the bitmap's length in bits. */
export function slotCount(grid: SlotGrid): number {
  return check(grid).count;
}

/** Whether slot `index` lies wholly inside the window, so a respondent was offered it. */
export function isSlotOffered(grid: SlotGrid, index: number): boolean {
  const checked = check(grid);
  if (!Number.isInteger(index) || index < 0 || index >= checked.count) {
    throw new RangeError(`Slot ${index} is outside the grid's ${checked.count} slots`);
  }
  return offered(grid, checked, index);
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Strict, padded standard base64; anything else is refused rather than half-read. */
function base64Bytes(text: string): number[] {
  if (text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) {
    throw new RangeError('Slots must be padded standard base64');
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 4) {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => BASE64.indexOf(text[i + k]!)) as [
      number,
      number,
      number,
      number,
    ];
    const bits = (a << 18) | (b << 12) | (Math.max(c, 0) << 6) | Math.max(d, 0);
    bytes.push(bits >> 16);
    if (c >= 0) bytes.push((bits >> 8) & 0xff);
    if (d >= 0) bytes.push(bits & 0xff);
  }
  return bytes;
}

/**
 * The slot indices a `slots` bitmap marks busy: bit `i` is slot `i`, most significant bit first,
 * padded to whole bytes. Refuses a bitmap that isn't base64 or doesn't cover exactly the grid's
 * slots, so the API can reject a bad response (#457). Bits in the padding are ignored.
 */
export function decodeSlotBitmap(grid: SlotGrid, bitmap: string): Set<number> {
  const { count } = check(grid);
  const bytes = base64Bytes(bitmap);
  if (bytes.length !== Math.ceil(count / 8)) {
    throw new RangeError(
      `Slots must be ${Math.ceil(count / 8)} bytes for ${count} slots, got ${bytes.length}`,
    );
  }
  const busy = new Set<number>();
  for (let index = 0; index < count; index++) {
    if (bytes[index >> 3]! & (0x80 >> (index & 7))) busy.add(index);
  }
  return busy;
}

function offeredSlots(grid: SlotGrid, checked: CheckedGrid): Interval[] {
  const slots: Interval[] = [];
  for (let index = 0; index < checked.count; index++) {
    if (offered(grid, checked, index)) {
      const startMs = grid.startMs + index * checked.slotMs;
      slots.push({ startMs, endMs: startMs + checked.slotMs });
    }
  }
  return unionIntervals(slots, checked.range);
}

/** The offered slots among `busySlots`, as merged busy intervals. Unoffered ones are ignored. */
export function slotsToBusy(grid: SlotGrid, busySlots: ReadonlySet<number>): Interval[] {
  const checked = check(grid);
  const busy: Interval[] = [];
  for (let index = 0; index < checked.count; index++) {
    if (busySlots.has(index) && offered(grid, checked, index)) {
      const startMs = grid.startMs + index * checked.slotMs;
      busy.push({ startMs, endMs: startMs + checked.slotMs });
    }
  }
  return unionIntervals(busy, checked.range);
}

/** The horizon's time the grid never offered — outside the window, and a ragged tail. */
export function closedTime(grid: SlotGrid): Interval[] {
  const checked = check(grid);
  return computeFreeIntervals(offeredSlots(grid, checked), checked.range);
}

/**
 * Each person's busy time over the grid's horizon, in input order: their responses and shared
 * free/busy unioned, clipped to the horizon, merged, plus the closed time everyone shares.
 */
export function aggregateAvailability(
  grid: SlotGrid,
  people: readonly AvailabilitySources[],
): AggregatedParticipant[] {
  const { range } = check(grid);
  const closed = closedTime(grid);
  return people.map((person) => {
    const responses = person.responses ?? [];
    const marked = responses.flatMap((bitmap) => slotsToBusy(grid, decodeSlotBitmap(grid, bitmap)));
    return {
      id: person.id,
      busy: unionIntervals([...closed, ...marked, ...(person.freeBusy ?? [])], range),
      answered: responses.length > 0 || person.freeBusy !== undefined,
    };
  });
}
