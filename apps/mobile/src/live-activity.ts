/**
 * What the iOS Live Activity shows (#719): the next timed event, on the Lock Screen and in the
 * Dynamic Island, from an hour before it starts until it ends.
 *
 * Pure, like `widget-day.ts`: events and a clock in, plain data out. The activity's layout
 * (`widgets/live-activity.ios.tsx`) can import nothing, so every word and ink is worked out here.
 *
 * **The pick is the small widget's lead**: the earliest-starting timed event on the person's own
 * shown calendars that has not ended, never an all-day one or an overlay's (the caller passes
 * the events the widget gets). Unlike the widget it is not bound to today: at 23:30 a train at
 * 00:15 is next.
 */
import { instantToZoned } from '@kairos/core';
import { clockFormat, inkFor } from '@kairos/ui';
import type { StoredEvent } from './calendar-store';
import { occurrencesIn } from './occurrences';
import { widgetEventLink } from './widget-day';
import type { WidgetOptions } from './widget-day';

/** How long before its start an event appears (owner's `shape`, 2026-10-21). */
export const LIVE_ACTIVITY_LEAD_MS = 60 * 60_000;

/** How far past the lead "what follows" is looked for. It is only ever the same day's. */
const FOLLOWING_MS = 24 * 60 * 60_000;

/** One event as the Live Activity prints it. */
export interface LiveActivityProps {
  /** Its start and end, as UTC instants: the countdowns run to these with Kairos closed. */
  startMs: number;
  endMs: number;
  /** Its start, `09:00`, in the one clock (`clockFormat`). */
  time: string;
  title: string;
  /** Its calendar's ink on Overprint and on Black Stock (`inkFor`). */
  inkLight: string;
  inkDark: string;
  /** The muted line: its location and `then 10:00`, each left out when there is none. */
  detail: string;
  /** What a tap opens: this occurrence, on the board, as the widget's links do. */
  link: string;
}

/** What the Live Activity shows at `nowMs`, or `null` when nothing starts within the hour. */
export function liveActivityAt(
  events: readonly StoredEvent[],
  nowMs: number,
  options: WidgetOptions,
): LiveActivityProps | null {
  const { timeZone, locale } = options;
  // `occurrencesIn` passes an event that doesn't repeat through whatever its time, so the
  // window is applied here as well.
  const timed = occurrencesIn(events, nowMs, nowMs + LIVE_ACTIVITY_LEAD_MS + FOLLOWING_MS, timeZone)
    .filter((event) => !event.allDay && event.endMs > nowMs)
    .sort((a, b) => a.startMs - b.startMs);
  const next = timed[0];
  if (next === undefined || next.startMs > nowMs + LIVE_ACTIVITY_LEAD_MS) return null;

  const clock = clockFormat(locale, timeZone);
  const day = (ms: number) => {
    const zoned = instantToZoned(ms, timeZone);
    return `${zoned.year}-${zoned.month}-${zoned.day}`;
  };
  const following = timed.find(
    (event) => event.startMs > next.startMs && day(event.startMs) === day(next.startMs),
  );
  const detail = [
    next.location.trim(),
    following === undefined ? '' : `then ${clock.format(new Date(following.startMs))}`,
  ]
    .filter((part) => part !== '')
    .join(' · ');

  return {
    startMs: next.startMs,
    endMs: next.endMs,
    time: clock.format(new Date(next.startMs)),
    title: next.title,
    inkLight: inkFor(next.colour, 'light'),
    inkDark: inkFor(next.colour, 'dark'),
    detail,
    link: widgetEventLink(next.id, next.startMs),
  };
}
