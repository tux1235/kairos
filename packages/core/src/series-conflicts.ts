/**
 * Recurrence-aware conflict detection for the P3 conflict banners (SSD §7 Dev C; #156).
 *
 * `detectConflicts` and `computeBusyIntervals` (availability.ts) work over already-expanded
 * single occurrences; a real calendar's events are RRULE series. This module is the glue:
 * expand each series to the occurrences that fall in a window, tag each with a stable
 * per-occurrence id, then hand the result to `detectConflicts` unchanged — neither function in
 * availability.ts needed to change for this.
 *
 * Deliberately does not know about `EventOverride` (ADR-008): a detached or modified occurrence
 * is a layer this module's caller has not been given yet (#152/#153 haven't landed). Every
 * occurrence produced here is the series' own unmodified shape.
 */

import { type RRule, expandRecurrence } from './recurrence.js';
import { type ZonedFields, zonedToInstant } from './timezone.js';
import {
  type BusyEvent,
  type EventConflict,
  type FreeBusyRange,
  detectConflicts,
} from './availability.js';

export interface EventSeries {
  id: string;
  /** Local wall-clock start of the first (or only) occurrence. */
  dtstart: ZonedFields;
  timeZone: string;
  /** UTC milliseconds; constant across every occurrence — RRULE varies the date, not the duration. */
  durationMs: number;
  allDay: boolean;
  busyStatus: 'busy' | 'free' | 'tentative';
  /** Absent means a single, non-recurring occurrence at `dtstart`. */
  rule?: RRule;
  /** Whether the user organises it, which decides the radar's resolutions (#466). Absent: unknown. */
  organiser?: boolean;
}

function occurrenceStarts(series: EventSeries, range: FreeBusyRange): number[] {
  if (!series.rule) {
    return [zonedToInstant(series.dtstart, series.timeZone)];
  }

  // Widen the lower bound so an occurrence that starts before the range but overlaps into it is
  // not skipped — expandRecurrence bounds the occurrence's *start*, not its span. `rangeEnd` is
  // always supplied so an unbounded rule (no COUNT/UNTIL) never throws here.
  return expandRecurrence(series.dtstart, series.timeZone, series.rule, {
    rangeStart: range.rangeStart - series.durationMs,
    rangeEnd: range.rangeEnd,
  });
}

/**
 * Expand every series to the `BusyEvent`s of its occurrences overlapping `range` — unclipped, so
 * an occurrence spanning the range boundary keeps its true extent (half-open: touching the
 * boundary is not overlapping). Series stay in input order; occurrences within a series stay
 * chronological. Feed the result straight to `detectConflicts` or `computeBusyIntervals`.
 */
export function expandSeriesToBusyEvents(
  series: readonly EventSeries[],
  range: FreeBusyRange,
): BusyEvent[] {
  const events: BusyEvent[] = [];

  for (const s of series) {
    for (const startMs of occurrenceStarts(s, range)) {
      const endMs = startMs + s.durationMs;
      if (endMs <= range.rangeStart || startMs >= range.rangeEnd) continue;

      events.push({
        id: `${s.id}#${startMs}`,
        startMs,
        endMs,
        allDay: s.allDay,
        busyStatus: s.busyStatus,
      });
    }
  }

  return events;
}

/** `detectConflicts` over every series' occurrences in `range` — the P3 conflict banner's query. */
export function detectSeriesConflicts(
  series: readonly EventSeries[],
  range: FreeBusyRange,
): EventConflict[] {
  return detectConflicts(expandSeriesToBusyEvents(series, range));
}
