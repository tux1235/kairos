/**
 * True free time (#464, D-4): "given working hours, commitments, travel time between
 * locations, buffers, and declared recovery needs", the time that is genuinely available, with
 * every removed piece labelled by why. A computed layer, never stored.
 *
 * **Working hours take the DB's shape** (`app_user.working_hours`, `0001_init.sql`): per
 * weekday, a list of wall-clock `[start, end)` ranges read in the person's zone, so they follow
 * DST. `packages/ui`'s single range is one such list repeated on chosen days; which days that
 * is stays the open reconciliation's call (PROJECT.md), not this module's. A weekday left out of
 * a non-empty object is a day off; no object, or `{}` (the column's default), limits nothing.
 *
 * **Travel is a fixed buffer, not a route** (`travelBasis: 'fixed'`): `travelMinutes` before an
 * event whose place differs from the last event that had one. There is no geocoder yet, and the
 * first event of a day (in `timeZone`) has no trip, because there is no home location: the last
 * place is forgotten at each local midnight (#549). Places compare trimmed,
 * case- and spacing-insensitive; an event with no place neither starts nor ends a trip.
 *
 * **Recovery** rests `restMinutes` after a continuous run of busy time at least
 * `afterBusyMinutes` long. **Buffers** pad every busy event on both sides. Buffers, travel and
 * recovery come only from timed `busy` events; an all-day `busy` event blocks its span (ADR-008)
 * and nothing more. Where these overlap, the first reason in this order labels the time: busy,
 * outside hours, travel, buffer, recovery.
 */
import { computeBusyIntervals, computeFreeIntervals, unionIntervals } from './availability.js';
import type { BusyEvent, FreeBusyRange, Interval } from './availability.js';
import { civilAt, localDayNumber } from './civil-date.js';
import type { CivilDay } from './civil-date.js';
import { clockMinutes } from './clock.js';
import { zonedToInstant } from './timezone.js';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export type WorkingDay = (typeof WEEKDAYS)[number];

/** `{"mon": [["09:00","17:00"]], ...}`, as `app_user.working_hours` stores it. */
export type WeeklyHours = Partial<Record<WorkingDay, ReadonlyArray<readonly [string, string]>>>;

export interface LocatedEvent extends BusyEvent {
  /** Free text, as events carry it. Empty or missing: no place. */
  location?: string | null;
}

export interface RecoveryRule {
  /** A continuous run of busy time at least this long earns a rest. */
  afterBusyMinutes: number;
  restMinutes: number;
}

export interface FreeTimeOptions {
  /** IANA zone working hours are read in: the person's `home_tz`. */
  timeZone: string;
  workingHours?: WeeklyHours;
  bufferMinutes?: number;
  travelMinutes?: number;
  recovery?: RecoveryRule;
}

export type UnavailableReason = 'busy' | 'outside_hours' | 'travel' | 'buffer' | 'recovery';

export interface RemovedTime extends Interval {
  reason: UnavailableReason;
}

export interface TrueFreeTime {
  /** Sorted, merged, inside the range. */
  free: Interval[];
  /** Sorted and disjoint; together with `free`, exactly the range. */
  removed: RemovedTime[];
  /** How travel was estimated: a fixed time per change of place, not a route. */
  travelBasis: 'fixed';
}

const MS_PER_MINUTE = 60_000;
const EVERYWHERE: FreeBusyRange = { rangeStart: -Infinity, rangeEnd: Infinity };

function durationMs(name: string, value: number, positive = false): number {
  if (!Number.isFinite(value) || value < 0 || (positive && value === 0)) {
    throw new RangeError(`${name} must be a finite number of minutes, got ${value}`);
  }
  return value * MS_PER_MINUTE;
}

function wallInstant(day: CivilDay, minuteOfDay: number, timeZone: string): number {
  // Through Date.UTC so `24:00` rolls over to the next day's midnight.
  const wall = new Date(Date.UTC(day.year, day.month - 1, day.day) + minuteOfDay * MS_PER_MINUTE);
  return zonedToInstant(
    {
      year: wall.getUTCFullYear(),
      month: wall.getUTCMonth() + 1,
      day: wall.getUTCDate(),
      hour: wall.getUTCHours(),
      minute: wall.getUTCMinutes(),
      second: 0,
    },
    timeZone,
  );
}

function workingTime(hours: WeeklyHours, range: FreeBusyRange, timeZone: string): Interval[] {
  const minutes: Partial<Record<WorkingDay, Array<[number, number]>>> = {};
  for (const weekday of WEEKDAYS) {
    minutes[weekday] = (hours[weekday] ?? []).map(([from, to]) => {
      const span: [number, number] = [clockMinutes(from), clockMinutes(to)];
      if (!(span[0] < span[1])) {
        throw new RangeError(`Working hours must start before they end, got ${from}–${to}`);
      }
      return span;
    });
  }

  // A day's hours end by its next midnight, so no day before rangeStart's reaches the range.
  const pieces: Interval[] = [];
  const last = localDayNumber(range.rangeEnd - 1, timeZone);
  for (let dayNumber = localDayNumber(range.rangeStart, timeZone); dayNumber <= last; dayNumber++) {
    const day = civilAt(dayNumber);
    for (const [from, to] of minutes[WEEKDAYS[day.weekday]!]!) {
      pieces.push({
        startMs: wallInstant(day, from, timeZone),
        endMs: wallInstant(day, to, timeZone),
      });
    }
  }
  return unionIntervals(pieces, range);
}

function place(event: LocatedEvent): string {
  return (event.location ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Each timed `busy` event whose place differs from the last such event's that had one, paired
 * with that earlier event: the trips travel time is reserved for (here and in #466's radar).
 * Ordered by start.
 *
 * With `timeZone`, only events starting on the same local day pair up, so a day's first event
 * has no trip (#549): free time's rule. Without it, any two consecutive events do. The radar
 * leaves it out, since 23:00 in one place and 00:15 in another is a tight trip all the same.
 */
export function placeChanges<E extends LocatedEvent>(
  events: readonly E[],
  timeZone?: string,
): Array<[E, E]> {
  const day = (event: E) => (timeZone === undefined ? 0 : localDayNumber(event.startMs, timeZone));
  const changes: Array<[E, E]> = [];
  let last: E | undefined;
  for (const event of events
    .filter((e) => !e.allDay && e.busyStatus === 'busy')
    .sort((a, b) => a.startMs - b.startMs)) {
    const here = place(event);
    if (!here) continue;
    if (last && here !== place(last) && day(last) === day(event)) changes.push([last, event]);
    last = event;
  }
  return changes;
}

/** The parts of `pieces` that `taken` doesn't cover; both sorted and disjoint. */
function subtract(pieces: readonly Interval[], taken: readonly Interval[]): Interval[] {
  return pieces.flatMap((piece) =>
    computeFreeIntervals(taken, { rangeStart: piece.startMs, rangeEnd: piece.endMs }),
  );
}

/** A person's true free time over `range`, and every piece of the rest, labelled by why. */
export function computeTrueFreeTime(
  events: readonly LocatedEvent[],
  range: FreeBusyRange,
  options: FreeTimeOptions,
): TrueFreeTime {
  const busy = computeBusyIntervals(events, range);
  const buffer = durationMs('bufferMinutes', options.bufferMinutes ?? 0);
  const travel = durationMs('travelMinutes', options.travelMinutes ?? 0);
  const recovery = options.recovery && {
    after: durationMs('afterBusyMinutes', options.recovery.afterBusyMinutes, true),
    rest: durationMs('restMinutes', options.recovery.restMinutes),
  };

  const timed = events
    .filter((event) => !event.allDay && event.busyStatus === 'busy')
    .sort((a, b) => a.startMs - b.startMs);

  const hours = options.workingHours;
  const outside =
    hours && Object.keys(hours).length > 0
      ? computeFreeIntervals(workingTime(hours, range, options.timeZone), range)
      : [];

  const trips = placeChanges(timed, options.timeZone).map(([, to]) => ({
    startMs: to.startMs - travel,
    endMs: to.startMs,
  }));

  const buffers = timed.flatMap((event) => [
    { startMs: event.startMs - buffer, endMs: event.startMs },
    { startMs: event.endMs, endMs: event.endMs + buffer },
  ]);

  const rests = recovery
    ? unionIntervals(timed, EVERYWHERE)
        .filter((run) => run.endMs - run.startMs >= recovery.after)
        .map((run) => ({ startMs: run.endMs, endMs: run.endMs + recovery.rest }))
    : [];

  const layers: Array<[UnavailableReason, Interval[]]> = [
    ['busy', busy],
    ['outside_hours', outside],
    ['travel', trips],
    ['buffer', buffers],
    ['recovery', rests],
  ];
  let claimed: Interval[] = [];
  const removed: RemovedTime[] = [];
  for (const [reason, pieces] of layers) {
    const own = subtract(unionIntervals(pieces, range), claimed);
    removed.push(...own.map((piece) => ({ ...piece, reason })));
    claimed = unionIntervals([...claimed, ...own], range);
  }

  return {
    free: computeFreeIntervals(claimed, range),
    removed: removed.sort((a, b) => a.startMs - b.startMs),
    travelBasis: 'fixed',
  };
}

/**
 * "When could I fit this?": the free intervals, within `range` if given, long enough to hold
 * `durationMinutes`, earliest first. Each is a window the thing can start anywhere in, as long
 * as it ends inside.
 */
export function findFreeSlots(
  free: readonly Interval[],
  durationMinutes: number,
  range: FreeBusyRange = EVERYWHERE,
): Interval[] {
  const duration = durationMs('durationMinutes', durationMinutes, true);
  return unionIntervals(free, range).filter((slot) => slot.endMs - slot.startMs >= duration);
}

/**
 * True free time as a solver participant's soft profile (D-4, `Participant.preferences`): every
 * removed piece except busy time, which belongs in `Participant.busy`, avoided with `score`.
 */
export function freeTimePreferences(
  result: TrueFreeTime,
  score = -1,
): Array<Interval & { score: number }> {
  if (!(score < 0))
    throw new RangeError(`An avoid preference needs a negative score, got ${score}`);
  const avoid = result.removed.filter((piece) => piece.reason !== 'busy');
  return unionIntervals(avoid, EVERYWHERE).map((piece) => ({ ...piece, score }));
}
