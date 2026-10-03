/**
 * Conflict detection and free/busy computation over timed events (SSD P2: "conflict detection,
 * free/busy computation").
 *
 * Half-open intervals throughout, `[startMs, endMs)`. Touching edges never conflict — a
 * 09:00–10:00 and a 10:00–11:00 meeting coexist — matching the rule `packages/ui`'s time grid
 * already established for lane assignment. Free/busy treats a touching pair differently on
 * purpose: two busy blocks that touch merge into one continuous busy run, because there is no
 * free time in the seam between them, even though the events themselves don't conflict.
 *
 * All-day events are deliberately excluded from conflict detection: whether two all-day events,
 * or an all-day and a timed event, "conflict" has no clear default, and guessing one here would
 * silently bake a product decision nobody made. Left open for whoever designs that surface.
 *
 * Free/busy is different (ADR-008): an all-day event follows `busy_status` like any other event,
 * blocking its whole span when `busy_status` is `busy` (a new all-day event defaults to `free`,
 * as Google and Apple do). `computeBusyIntervals` reads `busyStatus` off every event, timed or
 * all-day, and only a `busy` one blocks.
 *
 * `BusyEvent` is intentionally narrow — an id plus interval plus `allDay`/`busyStatus`, not a
 * full domain `Event`. Kairos has no single canonical event type shared across `packages/core`,
 * `packages/db` and `packages/ui` yet; defining one is a bigger, cross-cutting decision than
 * this module needs to make, so it isn't made here.
 */

export interface BusyEvent {
  id: string;
  /** UTC instant, milliseconds. */
  startMs: number;
  /** UTC instant, milliseconds, exclusive. */
  endMs: number;
  allDay: boolean;
  /** ADR-008: only `busy` blocks free/busy. Ignored by conflict detection, which drops all-day events outright. */
  busyStatus: 'busy' | 'free' | 'tentative';
}

export interface Interval {
  /** UTC instant, milliseconds. */
  startMs: number;
  /** UTC instant, milliseconds, exclusive. */
  endMs: number;
}

export interface EventConflict {
  /** The two conflicting events' ids, ordered so results are deterministic regardless of input order. */
  eventA: string;
  eventB: string;
  overlap: Interval;
}

export interface FreeBusyRange {
  /** UTC instant, milliseconds. */
  rangeStart: number;
  /** UTC instant, milliseconds, exclusive. */
  rangeEnd: number;
}

function requireWellFormed(events: readonly BusyEvent[]): void {
  for (const event of events) {
    if (event.endMs < event.startMs) {
      throw new RangeError(
        `Event ${event.id} has endMs (${event.endMs}) before startMs (${event.startMs})`,
      );
    }
  }
}

function requirePositiveRange(range: FreeBusyRange): void {
  if (!(range.rangeEnd > range.rangeStart)) {
    throw new RangeError(
      `Range must have rangeEnd > rangeStart, got rangeStart=${range.rangeStart} rangeEnd=${range.rangeEnd}`,
    );
  }
}

function timedOnly(events: readonly BusyEvent[]): BusyEvent[] {
  return events.filter((event) => !event.allDay);
}

/** ADR-008: free/busy reads `busyStatus` on every event, timed or all-day — only `busy` blocks. */
function onlyBusy(events: readonly BusyEvent[]): BusyEvent[] {
  return events.filter((event) => event.busyStatus === 'busy');
}

/**
 * Every pair of timed events whose intervals genuinely overlap (touching does not count).
 *
 * O(n²) worst case, pruned by a start-time sweep — fine at calendar scale (tens of events per
 * query), not built to scale past it.
 */
export function detectConflicts(events: readonly BusyEvent[]): EventConflict[] {
  requireWellFormed(events);
  const sorted = timedOnly(events).sort((a, b) => a.startMs - b.startMs);

  const conflicts: EventConflict[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const x = sorted[i] as BusyEvent;
    for (let j = i + 1; j < sorted.length; j += 1) {
      const y = sorted[j] as BusyEvent;
      if (y.startMs >= x.endMs) break; // sorted by start: no later j can overlap x either

      const overlapStart = Math.max(x.startMs, y.startMs);
      const overlapEnd = Math.min(x.endMs, y.endMs);
      if (overlapStart < overlapEnd) {
        const [eventA, eventB] = x.id < y.id ? [x.id, y.id] : [y.id, x.id];
        conflicts.push({ eventA, eventB, overlap: { startMs: overlapStart, endMs: overlapEnd } });
      }
    }
  }

  return conflicts.sort(
    (p, q) =>
      p.overlap.startMs - q.overlap.startMs ||
      p.eventA.localeCompare(q.eventA) ||
      p.eventB.localeCompare(q.eventB),
  );
}

/**
 * Merge every `busy` event's interval — timed or all-day (ADR-008) — into the minimal set of
 * non-overlapping busy blocks touching `range`, clipped to it. Touching blocks merge — there is
 * no free seam between them. `free`/`tentative` events, of either kind, never block.
 */
export function computeBusyIntervals(
  events: readonly BusyEvent[],
  range: FreeBusyRange,
): Interval[] {
  requireWellFormed(events);
  return unionIntervals(onlyBusy(events), range);
}

/**
 * Clip every interval to `range` and merge the overlapping or touching ones: the union of
 * several busy sources (#462), as the minimal sorted set of blocks. Input order doesn't matter.
 */
export function unionIntervals(intervals: readonly Interval[], range: FreeBusyRange): Interval[] {
  requirePositiveRange(range);
  for (const interval of intervals) {
    if (interval.endMs < interval.startMs) {
      throw new RangeError(
        `Interval has endMs (${interval.endMs}) before startMs (${interval.startMs})`,
      );
    }
  }

  const clipped = intervals
    .map((interval) => ({
      startMs: Math.max(interval.startMs, range.rangeStart),
      endMs: Math.min(interval.endMs, range.rangeEnd),
    }))
    .filter((interval) => interval.startMs < interval.endMs)
    .sort((a, b) => a.startMs - b.startMs);

  const merged: Interval[] = [];
  for (const interval of clipped) {
    const last = merged[merged.length - 1];
    if (last && interval.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, interval.endMs);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

/**
 * The complement of `busy` within `range`.
 *
 * `busy` must already be sorted and non-overlapping — the shape `computeBusyIntervals` returns.
 */
export function computeFreeIntervals(busy: readonly Interval[], range: FreeBusyRange): Interval[] {
  requirePositiveRange(range);

  const free: Interval[] = [];
  let cursor = range.rangeStart;

  for (const block of busy) {
    if (block.startMs > cursor) {
      free.push({ startMs: cursor, endMs: Math.min(block.startMs, range.rangeEnd) });
    }
    cursor = Math.max(cursor, block.endMs);
    if (cursor >= range.rangeEnd) break;
  }

  if (cursor < range.rangeEnd) free.push({ startMs: cursor, endMs: range.rangeEnd });
  return free;
}
