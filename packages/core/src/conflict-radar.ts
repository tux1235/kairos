/**
 * Conflict radar (#466, D-5): problems found ahead of time, each with the one-tap resolutions
 * that apply ("propose new time, shorten, delegate, decline").
 *
 * Three pure detectors, plus the scan layer that runs them together: `scanRadar` applies one
 * look-ahead window to all three and gives every alert a **stable id**, and `diffRadarAlerts`
 * says which alerts are new since the last pass and which have gone. That is what makes the
 * radar continuous without being a nuisance — a scan that cannot tell a new problem from one
 * already shown notifies about the same clash every time it runs.
 *
 * **Where it runs** (agreed on #466 by all three, 2026-10-06): clashes and travel on the
 * device, over the local database; invalidated sessions on the server, which is where a
 * published schedule and other people's free/busy live, pushed through #460. Both sides call
 * the same two functions with different parts of `RadarScanInput` filled in.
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

/** An alert with the id a repeated scan compares against. */
export type IdentifiedAlert = RadarAlert & { id: string };

export interface RadarScanInput {
  /**
   * The look-ahead. Each detector reads it in its own terms: a clash is reported for any
   * occurrence overlapping the window, a trip when the event there isn't time to reach begins
   * inside it, and an invalidated session when the session itself overlaps it. A trip already
   * made and a session already over are not news.
   */
  window: FreeBusyRange;
  /** Series to check against each other. Omitted: no clash scan. */
  series?: readonly EventSeries[];
  /** Events with places, and the buffer a change of place needs. Omitted: no travel scan. */
  travel?: { events: readonly RadarEvent[]; travelMinutes: number };
  /**
   * A published schedule's sessions and each participant's busy time, which must leave out the
   * schedule's own sessions (see `detectInvalidatedSessions`). Omitted: no session scan.
   */
  published?: {
    sessions: readonly PublishedSession[];
    busy: Readonly<Record<string, readonly Interval[]>>;
  };
}

export interface RadarDiff {
  /** Alerts this scan found that `seenIds` did not hold, in scan order. */
  appeared: IdentifiedAlert[];
  /** Ids in `seenIds` this scan no longer finds — a notification to withdraw. */
  resolved: string[];
}

/**
 * What the alert is *about*, as a string: the kind, then the occurrences or the session and
 * participant it concerns. Deliberately leaves out everything that can change while the
 * problem stays the same one — the overlap's extent, the gap and the travel estimate, the busy
 * time inside a session — so a consumer that has shown this alert once recognises it on every
 * later scan. A different occurrence of the same series is a different problem, and gets a
 * different id, because the occurrence's start is in it.
 */
export function radarAlertId(alert: RadarAlert): string {
  if (alert.kind === 'schedule_invalidated') {
    return `schedule_invalidated:${alert.sessionId}|${alert.participantId}`;
  }
  const [first, second] = alert.events;
  const ref = (event: RadarEventRef) => `${event.eventId}#${event.occurrenceStartMs}`;
  return `${alert.kind}:${ref(first)}|${ref(second)}`;
}

/** When the problem bites, which is the order a reader wants them in. */
function alertStartMs(alert: RadarAlert): number {
  switch (alert.kind) {
    case 'clash':
      return alert.overlap.startMs;
    case 'tight_travel':
      return alert.events[1].occurrenceStartMs; // the one there isn't time to reach
    case 'schedule_invalidated':
      return alert.busy[0]!.startMs;
  }
}

/**
 * One pass of the radar over `input`, soonest problem first and each alert carrying its id.
 * Ties break on the id, so the same input always scans to the same list — which is what lets
 * `diffRadarAlerts` mean anything.
 */
export function scanRadar(input: RadarScanInput): IdentifiedAlert[] {
  const { rangeStart, rangeEnd } = input.window;
  const alerts: RadarAlert[] = [];

  if (input.series) {
    alerts.push(...detectClashes(input.series, input.window));
  }
  if (input.travel) {
    alerts.push(
      ...detectTightTravel(input.travel.events, input.travel.travelMinutes).filter(
        (alert) =>
          alert.events[1].occurrenceStartMs >= rangeStart &&
          alert.events[1].occurrenceStartMs < rangeEnd,
      ),
    );
  }
  if (input.published) {
    const sessions = input.published.sessions.filter(
      (session) => session.endMs > rangeStart && session.startMs < rangeEnd,
    );
    alerts.push(...detectInvalidatedSessions(sessions, input.published.busy));
  }

  return (
    alerts
      .map((alert) => ({ ...alert, id: radarAlertId(alert) }))
      // Two problems can bite at the same instant; the id breaks that tie, and no two alerts in
      // one scan share one, so there is no third case.
      .sort((a, b) => alertStartMs(a) - alertStartMs(b) || (a.id < b.id ? -1 : 1))
  );
}

/**
 * What changed between the alerts a consumer has already acted on and this scan's. `seenIds`
 * is ids rather than alerts because ids are the only part worth storing: a stored alert would
 * be stale the moment the gap or the overlap moved, and the id would still match.
 */
export function diffRadarAlerts(
  seenIds: readonly string[],
  alerts: readonly IdentifiedAlert[],
): RadarDiff {
  const seen = new Set(seenIds);
  const found = new Set(alerts.map((alert) => alert.id));
  return {
    appeared: alerts.filter((alert) => !seen.has(alert.id)),
    resolved: seenIds.filter((id) => !found.has(id)),
  };
}
