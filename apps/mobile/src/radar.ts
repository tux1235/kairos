/**
 * The conflict radar on the device (D-5, #471): what core's `scanRadar` finds in the person's
 * next `RADAR_DAYS`, said as the board lists it.
 *
 * **Where it runs** was agreed on #466 by all three (2026-10-06): clashes and travel here, over
 * the local database; a published schedule invalidated by somebody's new constraint on the
 * server, with #460's push. So this fills in `series` and `travel` and never `published`.
 *
 * **It is asked about the occurrences the board draws** (`occurrencesIn`), each handed to core
 * as a one-off. Core's own series expansion knows nothing of ADR-008's overrides — it would
 * report a cancelled week as a clash — and `conflicts.ts` already asks the same way for the
 * same reason. An alert's events are then the board's own ids, so the board can mark them.
 *
 * **The fixes are the ones this phone can make now** (owner, 2026-10-08): on the person's own
 * event, a new time or a shorter one. On an event they were invited to, or on a calendar Kairos
 * can only read, the alert says why it can't be moved; an invitation they can answer offers
 * Decline, and on Outlook a proposed new time (#583). Delegating waits.
 */
import { instantToZoned, scanRadar } from '@kairos/core';
import type { EventSeries, IdentifiedAlert, RadarEvent, RadarEventRef } from '@kairos/core';
import type { Invitation, RadarFix, RadarItem } from '@kairos/ui';
import { occurrencesIn } from './occurrences';
import type { StoredEvent } from './calendar-store';

/** How far ahead the radar looks: past the SSD's "a recurring event … six weeks out". */
export const RADAR_DAYS = 60;

const MINUTE = 60_000;
const DAY = 86_400_000;

export interface RadarInput {
  /** The person's own events, as the board holds them: hidden calendars and overlays left out. */
  events: readonly StoredEvent[];
  /** Whether Kairos may write the event's calendar (#327). */
  writable: (event: StoredEvent) => boolean;
  /** The person's account addresses, to tell an event they organise from one they're invited to. */
  ownAddresses: readonly string[];
  /** This account's row on an invitation it can answer (`invitationFor`), or `null`. */
  invitation: (event: StoredEvent) => Invitation | null;
  /** The travel setting (#471). `0` turns the travel scan off. */
  travelMinutes: number;
  timeZone: string;
  nowMs: number;
}

/** Every problem in the next `RADAR_DAYS`, soonest first, each with the fixes that apply. */
export function scanBoard(input: RadarInput): RadarItem[] {
  return scanBoardAlerts(input).items;
}

/**
 * The same scan, with core's alerts beside the board's items (#548): `diffRadarAlerts` takes the
 * alerts, and a notification says what the item says. An alert the board can't list (an event it
 * doesn't hold) is left out of both.
 */
export function scanBoardAlerts(input: RadarInput): {
  alerts: IdentifiedAlert[];
  items: RadarItem[];
} {
  const window = { rangeStart: input.nowMs, rangeEnd: input.nowMs + RADAR_DAYS * DAY };
  const [from, to] = [window.rangeStart - DAY, window.rangeEnd + DAY];
  // `occurrencesIn` passes every one-off through whatever its date; years of synced history are
  // not the next sixty days.
  const occurrences = occurrencesIn(input.events, from, to, input.timeZone).filter(
    (event) => event.endMs > from && event.startMs < to,
  );
  const byId = new Map(occurrences.map((event) => [event.id, event]));
  const organiser = (event: StoredEvent) => organises(event, input.ownAddresses);

  const series = occurrences.map((event): EventSeries => ({
    id: event.id,
    dtstart: instantToZoned(event.startMs, 'UTC'),
    timeZone: 'UTC',
    durationMs: event.endMs - event.startMs,
    allDay: event.allDay,
    busyStatus: 'busy',
    organiser: organiser(event),
  }));
  const travel =
    input.travelMinutes > 0
      ? {
          travelMinutes: input.travelMinutes,
          events: occurrences.map((event): RadarEvent => ({
            id: event.id,
            startMs: event.startMs,
            endMs: event.endMs,
            allDay: event.allDay,
            busyStatus: 'busy',
            location: event.location,
            organiser: organiser(event),
          })),
        }
      : undefined;

  const alerts: IdentifiedAlert[] = [];
  const items: RadarItem[] = [];
  for (const alert of scanRadar({ window, series, travel })) {
    const item = toItem(alert, byId, input, organiser);
    if (item === null) continue;
    alerts.push(alert);
    items.push(item);
  }
  return { alerts, items };
}

/**
 * Whether the person organises the event: one they made on this phone or in Kairos carries no
 * organiser; a provider's names one, which is theirs when it is one of their addresses. With no
 * addresses known yet (the accounts have not answered), unknown.
 */
function organises(event: StoredEvent, ownAddresses: readonly string[]): boolean | undefined {
  if (event.organiser === undefined) return true;
  if (ownAddresses.length === 0) return undefined;
  return ownAddresses.some((address) => address.toLowerCase() === event.organiser!.toLowerCase());
}

function toItem(
  alert: IdentifiedAlert,
  byId: ReadonlyMap<string, StoredEvent>,
  input: RadarInput,
  organiser: (event: StoredEvent) => boolean | undefined,
): RadarItem | null {
  if (alert.kind === 'schedule_invalidated') return null;
  const found = (ref: RadarEventRef) => byId.get(ref.eventId);
  const pair = [found(alert.events[0]), found(alert.events[1])];
  if (pair[0] === undefined || pair[1] === undefined) return null;
  // A clash in start order; a trip as core gives it, from the one before to the one after.
  const [first, second] =
    alert.kind === 'clash' ? pair.sort((a, b) => a!.startMs - b!.startMs) : pair;
  const events = [first!, second!] as const;
  const canFix = (event: StoredEvent) => input.writable(event) && organiser(event) !== false;
  const move = (event: StoredEvent): RadarFix => ({
    kind: 'move',
    eventId: event.id,
    title: event.title,
  });
  const fixes: RadarFix[] = [];
  // An invitation is answered rather than moved (#583): after the moves, once per event.
  const answer = () => {
    for (const event of events) {
      const reply = input.invitation(event);
      if (reply === null) continue;
      const fix = { eventId: event.id, title: event.title, email: reply.email };
      if (reply.rsvp !== 'declined') fixes.push({ kind: 'decline', ...fix });
      if (reply.canPropose) fixes.push({ kind: 'propose', ...fix });
    }
  };

  if (alert.kind === 'clash') {
    for (const event of events) if (canFix(event)) fixes.push(move(event));
    // The earlier one ends where the later begins; two that start together have no such end.
    if (canFix(events[0]) && events[0].startMs < events[1].startMs) {
      fixes.push(shorten(events[0], events[1].startMs));
    }
  } else {
    if (canFix(events[1])) fixes.push(move(events[1]));
    const end = events[1].startMs - alert.travelMinutes * MINUTE;
    if (canFix(events[0]) && end > events[0].startMs) fixes.push(shorten(events[0], end));
  }

  answer();

  const summary = (event: StoredEvent) => ({
    id: event.id,
    title: event.title,
    startMs: event.startMs,
    endMs: event.endMs,
  });
  return {
    id: alert.id,
    kind: alert.kind,
    atMs: alert.kind === 'clash' ? alert.overlap.startMs : events[1].startMs,
    events: [summary(events[0]), summary(events[1])],
    ...(alert.kind === 'tight_travel'
      ? { gapMinutes: alert.gapMinutes, travelMinutes: alert.travelMinutes }
      : {}),
    fixes,
    note: noteFor(events, input, organiser),
  };
}

function shorten(event: StoredEvent, endMs: number): RadarFix {
  return { kind: 'shorten', eventId: event.id, title: event.title, endMs };
}

/** Why one of the alert's events has no fix, said once for the first such event. */
function noteFor(
  events: readonly StoredEvent[],
  input: RadarInput,
  organiser: (event: StoredEvent) => boolean | undefined,
): string | null {
  for (const event of events) {
    if (!input.writable(event)) return `${event.title} is on a calendar Kairos can only read.`;
    if (organiser(event) === false) {
      return `You’re invited to ${event.title}, so only its organiser can move it.`;
    }
  }
  return null;
}
