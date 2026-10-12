/**
 * Repeats an imported file never called repeats (#656, FR-10, ADR-032). Many exported
 * timetables — a faculty's personal student schedule, for one — write every lesson as its own
 * `VEVENT` with no `RRULE`, so a weekly lecture arrives as fifteen unrelated events. Where the
 * file plainly means one series, `foldRepeats` makes it one: the first event becomes the master
 * with an `RRULE` and a `COUNT`, and the rest are dropped.
 *
 * **Only the obvious.** Events fold when every field is the same but the date — title, place,
 * notes, link, busy status, alerts, colour, tags, all-day, and the same local start and end — at
 * least three of them, each exactly 7 days after the last (weekly) or on the same day of the
 * next month (monthly). The comparison is made on the wall clock of the event's zone, so a run
 * across a clock change holds; an event written as a UTC instant is judged, and its series
 * written, in the importer's zone (`defaultTz`), since `UTC` has no clock change for a lecture
 * at 08:15 to keep to. A missed week ends a run. Anything less certain is left as it came.
 *
 * The master keeps the first event's `UID`, so importing the same file again updates that series
 * in place (#223) rather than making a second one. Import only: CalDAV sync and feed refreshes
 * key every event by its own `UID`, and folding there would change what they track.
 */
import { civilDayNumber, instantToZoned, type ZonedFields } from '@kairos/core';
import type { EventInput } from '@kairos/db';
import type { ImportedException } from './ics-import.js';

/** At least this many make a run obvious; two could be anything. */
const LEAST = 3;

interface Candidate {
  index: number;
  event: EventInput;
  tz: string;
  /** Civil day number of the local start, in `tz`. */
  day: number;
  start: ZonedFields;
}

/**
 * The events, with each obvious weekly or monthly run folded into one series. `exceptions` names
 * series the file already has; an event one of them is about is never folded. The order is kept,
 * a series standing where its first event stood.
 */
export function foldRepeats(
  events: readonly EventInput[],
  exceptions: readonly ImportedException[],
  defaultTz: string,
): EventInput[] {
  const touched = new Set(exceptions.map((exception) => exception.uid));
  const groups = new Map<string, Candidate[]>();
  events.forEach((event, index) => {
    if (event.rrule !== null || (event.uid != null && touched.has(event.uid))) return;
    const tz = event.tz === 'UTC' ? defaultTz : event.tz;
    const startMs = Date.parse(event.start_utc);
    const start = instantToZoned(startMs, tz);
    const end = instantToZoned(Date.parse(event.end_utc), tz);
    const day = civilDayNumber(start.year, start.month, start.day);
    const span = civilDayNumber(end.year, end.month, end.day) - day;
    const key = JSON.stringify([
      event.title,
      event.location,
      event.notes,
      event.url,
      event.busy_status,
      event.all_day,
      event.alerts,
      event.alarm,
      event.colour,
      [...event.tags].sort(),
      tz,
      [start.hour, start.minute, start.second],
      [span, end.hour, end.minute, end.second],
    ]);
    const group = groups.get(key);
    const candidate = { index, event, tz, day, start };
    if (group === undefined) groups.set(key, [candidate]);
    else group.push(candidate);
  });

  // Index of a run's first event → its series; index of every other event in a run → dropped.
  const series = new Map<number, EventInput>();
  const dropped = new Set<number>();
  const take = (run: Candidate[], freq: 'WEEKLY' | 'MONTHLY') => {
    const [first] = run;
    series.set(first!.index, {
      ...first!.event,
      tz: first!.tz,
      rrule: `FREQ=${freq};COUNT=${run.length}`,
    });
    for (const each of run.slice(1)) dropped.add(each.index);
  };

  for (const group of groups.values()) {
    group.sort((a, b) => a.day - b.day);
    // Weekly first, one weekday at a time: a course on Monday and Thursday is two series.
    const left: Candidate[] = [];
    for (const run of runs(byWeekday(group), (a, b) => b.day - a.day === 7)) {
      if (run.length >= LEAST) take(run, 'WEEKLY');
      else left.push(...run);
    }
    left.sort((a, b) => a.day - b.day);
    const byDate = groupBy(left, (each) => String(each.start.day));
    for (const run of runs(byDate, (a, b) => monthIndex(b) - monthIndex(a) === 1)) {
      if (run.length >= LEAST) take(run, 'MONTHLY');
    }
  }

  return events.flatMap((event, index) => (dropped.has(index) ? [] : [series.get(index) ?? event]));
}

function monthIndex(candidate: Candidate): number {
  return candidate.start.year * 12 + candidate.start.month;
}

function byWeekday(group: Candidate[]): Candidate[][] {
  return groupBy(group, (each) => String(((each.day % 7) + 7) % 7));
}

function groupBy(list: Candidate[], key: (each: Candidate) => string): Candidate[][] {
  const out = new Map<string, Candidate[]>();
  for (const each of list) {
    const bucket = out.get(key(each));
    if (bucket === undefined) out.set(key(each), [each]);
    else bucket.push(each);
  }
  return [...out.values()];
}

/** Each list, already in day order, cut wherever `next` does not hold between neighbours. */
function runs(
  lists: Candidate[][],
  next: (previous: Candidate, current: Candidate) => boolean,
): Candidate[][] {
  const out: Candidate[][] = [];
  for (const list of lists) {
    let run: Candidate[] = [];
    for (const each of list) {
      if (run.length > 0 && !next(run[run.length - 1]!, each)) {
        out.push(run);
        run = [];
      }
      run.push(each);
    }
    if (run.length > 0) out.push(run);
  }
  return out;
}
