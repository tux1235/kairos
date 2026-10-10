/**
 * Conflict radar alerts as the board lists them (D-5, #471).
 *
 * View logic only. `packages/core`'s `scanRadar` finds the problems and gives each its stable id
 * (#466); the client says which of the person's events each is about and what can be done from
 * here, and this file says it in words.
 */
import { clockFormat } from './clock';

export interface RadarEventSummary {
  /** The board's id for the occurrence, so the board can mark it. */
  id: string;
  title: string;
  startMs: number;
  endMs: number;
}

/**
 * A fix this phone can make now (owner, 2026-10-08): on the person's own event, move it to a
 * free time or shorten it; on an invitation they can answer (#583), decline it, or propose a new
 * time where the provider takes one. Delegating waits.
 */
export interface RadarFix {
  kind: 'move' | 'shorten' | 'decline' | 'propose';
  /** The board's id for the occurrence it changes. */
  eventId: string;
  /** Its title, which names the fix: two events can each be moved. */
  title: string;
  /** For `shorten`: where the event would end instead. */
  endMs?: number;
  /** For `decline` and `propose`: this account's address on the invitation. */
  email?: string;
}

export interface RadarItem {
  /** Core's stable id: the same problem keeps it from one scan to the next. */
  id: string;
  kind: 'clash' | 'tight_travel';
  /** When it bites: the overlap's start, or the start of the event there isn't time to reach. */
  atMs: number;
  /** A clash's two, in start order; a trip's from-event, then the one it can't reach in time. */
  events: readonly [RadarEventSummary, RadarEventSummary];
  /** A trip's gap and the travel it needs, in minutes. */
  gapMinutes?: number;
  travelMinutes?: number;
  fixes: readonly RadarFix[];
  /** Why there is no fix for one of its events: invited to it, or Kairos can only read it. */
  note: string | null;
}

export interface RadarReading {
  timeZone: string;
  locale?: string;
}

/** The three lines a row prints: when, what, and the detail. */
export function describeRadarItem(
  item: RadarItem,
  reading: RadarReading,
): { when: string; headline: string; detail: string | null } {
  const day = new Intl.DateTimeFormat(reading.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: reading.timeZone,
  });
  const clock = clockFormat(reading.locale, reading.timeZone);
  const when = `${day.format(new Date(item.atMs))} · ${clock.format(new Date(item.atMs))}`;
  const [first, second] = item.events;
  if (item.kind === 'clash') {
    return { when, headline: `${first.title} overlaps ${second.title}`, detail: null };
  }
  const gap = item.gapMinutes ?? 0;
  return {
    when,
    headline: `No time to get to ${second.title}`,
    detail:
      (gap === 0 ? `Straight after ${first.title}` : `${gap} min after ${first.title}`) +
      `, and the trip takes ${item.travelMinutes ?? 0} min.`,
  };
}

const FIX_VERB = { move: 'Move', shorten: 'Shorten', decline: 'Decline' } as const;

/** A fix's word on its pill: `Move Standup`, `Shorten Standup`, `Decline Standup`. */
export function radarFixLabel(fix: RadarFix): string {
  if (fix.kind === 'propose') return `Propose a new time for ${fix.title}`;
  return `${FIX_VERB[fix.kind]} ${fix.title}`;
}

/** What a trip too tight says on the board's block for the event it can't reach (#471). */
export function travelWarning(item: RadarItem): string {
  const gap = item.gapMinutes ?? 0;
  const travel = item.travelMinutes ?? 0;
  return gap === 0
    ? `No time to get here, ${travel} min needed`
    : `${gap} min to get here, ${travel} needed`;
}
