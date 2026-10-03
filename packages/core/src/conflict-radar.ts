/**
 * Conflict radar (#466, D-5): problems found ahead of time, each with the one-tap resolutions
 * that apply ("propose new time, shorten, delegate, decline").
 *
 * Three pure detectors, which the caller runs over whatever look-ahead it chooses. **Where the
 * radar runs** ("continuous", "background": on the device over local data, or on the server
 * with a push, #460) is still to be decided with Dev A and Dev B; these work either way.
 *
 * - `detectClashes`: occurrences of series (and one-offs) overlapping over the window, through
 *   `detectConflicts`' rules: touching never clashes, all-day events are left out.
 * - `detectTightTravel`: consecutive events in different places with less gap than the travel
 *   time, by #464's travel rule (`placeChanges`). Overlapping events are a clash, not this.
 * - `detectInvalidatedSessions`: a published schedule's session (#456) in which a participant
 *   has since become busy.
 *
 * **Resolutions** follow who the user is to each event: an organiser can propose a new time or
 * shorten; an invitee can propose a new time (a counter-proposal, as #357), delegate or decline.
 * Unknown offers all four. A published session's only resolution is a new time: its length is
 * the job's, and participants answer through the coordinator.
 */
import { detectConflicts, unionIntervals } from './availability.js';
import type { FreeBusyRange, Interval } from './availability.js';
import { placeChanges } from './free-time.js';
import type { LocatedEvent } from './free-time.js';
import { expandSeriesToBusyEvents } from './series-conflicts.js';
import type { EventSeries } from './series-conflicts.js';

export type RadarResolution = 'propose_new_time' | 'shorten' | 'delegate' | 'decline';

export interface RadarEvent extends LocatedEvent {
  /** Whether the user organises it. Absent: unknown. */
  organiser?: boolean;
}

export interface RadarEventRef {
  /** The event's (or series') id. */
  eventId: string;
  /** The occurrence's start, UTC milliseconds, so a series' one occurrence is named. */
  occurrenceStartMs: number;
  resolutions: RadarResolution[];
}

export interface ClashAlert {
  kind: 'clash';
  overlap: Interval;
  events: [RadarEventRef, RadarEventRef];
}

export interface TightTravelAlert {
  kind: 'tight_travel';
  gapMinutes: number;
  travelMinutes: number;
  /** The earlier event, then the one there isn't time to reach. */
  events: [RadarEventRef, RadarEventRef];
}

export interface InvalidatedSessionAlert {
  kind: 'schedule_invalidated';
  sessionId: string;
  participantId: string;
  /** The participant's busy time inside the session, merged. */
  busy: Interval[];
  resolutions: RadarResolution[];
}

export type RadarAlert = ClashAlert | TightTravelAlert | InvalidatedSessionAlert;

export interface PublishedSession {
  sessionId: string;
  participantIds: readonly string[];
  startMs: number;
  endMs: number;
}

const MS_PER_MINUTE = 60_000;

function resolutionsFor(organiser: boolean | undefined): RadarResolution[] {
  if (organiser === true) return ['propose_new_time', 'shorten'];
  if (organiser === false) return ['propose_new_time', 'delegate', 'decline'];
  return ['propose_new_time', 'shorten', 'delegate', 'decline'];
}

/** Every clash among the series' occurrences in `window`, ordered by when it begins. */
export function detectClashes(series: readonly EventSeries[], window: FreeBusyRange): ClashAlert[] {
  const occurrences = new Map<string, RadarEventRef>();
  const events = series.flatMap((s) =>
    expandSeriesToBusyEvents([s], window).map((occurrence) => {
      occurrences.set(occurrence.id, {
        eventId: s.id,
        occurrenceStartMs: occurrence.startMs,
        resolutions: resolutionsFor(s.organiser),
      });
      return occurrence;
    }),
  );
  return detectConflicts(events).map((conflict) => ({
    kind: 'clash' as const,
    overlap: conflict.overlap,
    events: [occurrences.get(conflict.eventA)!, occurrences.get(conflict.eventB)!],
  }));
}

/** Consecutive events in different places with less than `travelMinutes` between them. */
export function detectTightTravel(
  events: readonly RadarEvent[],
  travelMinutes: number,
): TightTravelAlert[] {
  if (!(travelMinutes > 0 && Number.isFinite(travelMinutes))) {
    throw new RangeError(`travelMinutes must be a positive number, got ${travelMinutes}`);
  }
  const ref = (event: RadarEvent): RadarEventRef => ({
    eventId: event.id,
    occurrenceStartMs: event.startMs,
    resolutions: resolutionsFor(event.organiser),
  });
  return placeChanges(events)
    .map(([from, to]) => ({ from, to, gap: (to.startMs - from.endMs) / MS_PER_MINUTE }))
    .filter(({ gap }) => gap >= 0 && gap < travelMinutes)
    .map(({ from, to, gap }) => ({
      kind: 'tight_travel' as const,
      gapMinutes: gap,
      travelMinutes,
      events: [ref(from), ref(to)],
    }));
}

/**
 * Each published session in which one of its participants is now busy. `busy` must leave out
 * the published schedule's own sessions, which a subscriber's calendar holds once the feed is
 * subscribed, or every session would flag itself.
 */
export function detectInvalidatedSessions(
  sessions: readonly PublishedSession[],
  busy: Readonly<Record<string, readonly Interval[]>>,
): InvalidatedSessionAlert[] {
  return sessions.flatMap((session) =>
    session.participantIds.flatMap((participantId): InvalidatedSessionAlert[] => {
      const inside = unionIntervals(busy[participantId] ?? [], {
        rangeStart: session.startMs,
        rangeEnd: session.endMs,
      });
      return inside.length === 0
        ? []
        : [
            {
              kind: 'schedule_invalidated',
              sessionId: session.sessionId,
              participantId,
              busy: inside,
              resolutions: ['propose_new_time'],
            },
          ];
    }),
  );
}
