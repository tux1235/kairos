import type { SharedBusyEvent } from '@kairos/db';
import {
  computeBusyIntervals,
  expandRecurrence,
  instantToZoned,
  parseRRule,
  type BusyEvent,
  type FreeBusyRange,
  type Interval,
} from '@kairos/core';

/**
 * #458: a sharer's busy time over a job's horizon, from their events' times (`0019`'s
 * `shared_busy_events`). Only intervals leave here: no event, not even how many there were.
 *
 * A series is expanded with core's `expandRecurrence` in its own zone, then each occurrence is
 * cancelled or changed by its exception, as the client draws it (`apps/mobile`'s
 * `occurrences.ts`). An override may move an occurrence by days, so the expansion looks a week
 * either side of the horizon. A rule core refuses counts as the one event it was stored as, the
 * client's fallback too: hiding the time would be the worse failure. Only `busy` blocks
 * (ADR-008), whatever the event's kind.
 */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function occurrencesOf(event: SharedBusyEvent, range: FreeBusyRange): BusyEvent[] {
  const startMs = Date.parse(event.start_utc);
  const durationMs = Date.parse(event.end_utc) - startMs;
  const stored: BusyEvent = {
    id: event.start_utc,
    startMs,
    endMs: startMs + durationMs,
    allDay: event.all_day,
    busyStatus: event.busy_status,
  };
  if (event.rrule === null) return [stored];

  let starts: number[];
  try {
    starts = expandRecurrence(
      instantToZoned(startMs, event.tz),
      event.tz,
      parseRRule(event.rrule),
      {
        rangeStart: range.rangeStart - durationMs - WEEK_MS,
        rangeEnd: range.rangeEnd + WEEK_MS,
      },
    );
  } catch {
    return [stored];
  }
  const exceptions = new Map(
    event.exceptions.map((exception) => [Date.parse(exception.recurrence_id), exception]),
  );
  return starts.flatMap((at): BusyEvent[] => {
    const exception = exceptions.get(at);
    if (exception?.cancelled) return [];
    const start = exception?.start_utc ? Date.parse(exception.start_utc) : at;
    const end = exception?.end_utc ? Date.parse(exception.end_utc) : start + durationMs;
    return [
      {
        id: String(at),
        startMs: start,
        endMs: Math.max(start, end),
        allDay: exception?.all_day ?? event.all_day,
        busyStatus: exception?.busy_status ?? event.busy_status,
      },
    ];
  });
}

/** The merged busy intervals of `events` inside `range`. */
export function sharedBusy(events: readonly SharedBusyEvent[], range: FreeBusyRange): Interval[] {
  return computeBusyIntervals(
    events.flatMap((event) => occurrencesOf(event, range)),
    range,
  );
}
