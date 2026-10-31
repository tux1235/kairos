/**
 * What the home-screen widgets show (#718): today's next events, read off the calendar at one
 * instant, and the timeline of those readings a phone steps through with Kairos closed.
 *
 * Pure, like `reminders.ts`: events and a clock in, plain data out. The two widgets (iOS's
 * `expo-widgets`, Android's `react-native-android-widget`) only draw it, and a widget can import
 * nothing, so every word and ink is worked out here, ready to print.
 *
 * **The widget shows what the board shows, less other people's.** A hidden calendar's events are
 * left out (FR-13), and so is an overlay's (#470): the widget answers "what am I doing next".
 */
import { instantToZoned, zonedToInstant } from '@kairos/core';
import { clockFormat, inkFor } from '@kairos/ui';
import type { StoredEvent } from './calendar-store';
import { occurrencesIn } from './occurrences';

/** How many of today's events the medium widget lists before it counts the rest. */
const ROWS = 3;

/** One event as a widget prints it. */
export interface WidgetEvent {
  /** Its start, `09:00`, in the one clock (`clockFormat`). */
  time: string;
  title: string;
  /** Its calendar's ink on Overprint and on Black Stock (`inkFor`): the widget follows the phone. */
  inkLight: string;
  inkDark: string;
  /** What a tap on it opens: this occurrence, on the board. */
  link: string;
}

export interface WidgetDay {
  /** The day it is about, in the home zone: `10` and `THU`. */
  dayNumber: string;
  weekday: string;
  /**
   * `ahead`: today has timed events still to end. `over`: it had events and none is left.
   * `empty`: nothing at all today.
   */
  state: 'ahead' | 'over' | 'empty';
  /** Today's all-day events' titles. Medium prints them on one line; small leaves them out. */
  allDay: string[];
  /** What small leads with: the event under way (`now`), or else the next one. */
  lead: (WidgetEvent & { now: boolean }) | null;
  /** When the event after the lead starts, for small's `then 16:30`. */
  then: string | null;
  /** Medium's rows: the first three of today's timed events still to end. */
  rows: WidgetEvent[];
  /** How many more of them today, past the rows. */
  more: number;
  /** Tomorrow's first event (a timed one before an all-day one), once nothing is ahead today. */
  tomorrow: (WidgetEvent & { allDay: boolean }) | null;
  /** What a tap anywhere else opens: the board, on today. */
  link: string;
}

/** One step of the timeline: from `atMs`, the widget shows `day`. */
export interface WidgetEntry {
  atMs: number;
  day: WidgetDay;
}

export interface WidgetOptions {
  /** The home zone: the day the widget is about, and every reading in it. */
  timeZone: string;
  locale?: string;
}

const LINK = 'kairos://widget';

/** A tap anywhere on the widget but an event: the board, on today. */
export const WIDGET_TODAY_LINK = LINK;

/** A tap on an event: the board opens that occurrence, by its id and its start. */
export function widgetEventLink(eventId: string, startMs: number): string {
  return `${LINK}?event=${encodeURIComponent(eventId)}&at=${startMs}`;
}

/**
 * The board's address for a widget's link (`open-with.ts` hands every incoming address here),
 * whole or as the path the router reads off it. `null` for anything else.
 */
export function widgetPath(path: string): string | null {
  const match = /^(?:kairos:\/\/|\/)?widget\/?(\?.+)?$/.exec(path);
  if (match === null) return null;
  return match[1] === undefined ? '/?today=1' : '/' + match[1];
}

/** The occurrence a widget's link names, from the board's query. `null` when it names none. */
export function widgetLinkTarget(params: {
  event?: string;
  at?: string;
}): { eventId: string; startMs: number } | null {
  if (params.event === undefined || params.at === undefined) return null;
  const startMs = Number(params.at);
  return Number.isFinite(startMs) ? { eventId: params.event, startMs } : null;
}

/** What the widget shows at `atMs`. */
export function widgetDay(
  events: readonly StoredEvent[],
  atMs: number,
  options: WidgetOptions,
): WidgetDay {
  const { timeZone, locale } = options;
  const today = startOfDay(atMs, timeZone);
  const tomorrow = nextDay(today, timeZone);
  const dayAfter = nextDay(tomorrow, timeZone);
  const clock = clockFormat(locale, timeZone);
  const print = (event: StoredEvent): WidgetEvent => ({
    time: clock.format(new Date(event.startMs)),
    title: event.title,
    inkLight: inkFor(event.colour, 'light'),
    inkDark: inkFor(event.colour, 'dark'),
    link: widgetEventLink(event.id, event.startMs),
  });

  const drawn = occurrencesIn(events, today, dayAfter, timeZone).sort(
    (a, b) => a.startMs - b.startMs,
  );
  const todays = drawn.filter((event) => event.startMs < tomorrow && event.endMs > today);
  const allDay = todays.filter((event) => event.allDay);
  const ahead = todays.filter((event) => !event.allDay && event.endMs > atMs);
  const first = ahead[0];
  const tomorrows = drawn.filter((event) => event.startMs >= tomorrow && event.startMs < dayAfter);
  const next = tomorrows.find((event) => !event.allDay) ?? tomorrows[0];

  const zoned = instantToZoned(atMs, timeZone);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone })
    .format(new Date(atMs))
    .replace(/\.$/, '')
    .toUpperCase();

  return {
    dayNumber: String(zoned.day),
    weekday,
    state: ahead.length > 0 ? 'ahead' : todays.length > 0 ? 'over' : 'empty',
    allDay: allDay.map((event) => event.title),
    lead: first === undefined ? null : { ...print(first), now: first.startMs <= atMs },
    then: ahead[1] === undefined ? null : clock.format(new Date(ahead[1].startMs)),
    rows: ahead.slice(0, ROWS).map(print),
    more: Math.max(0, ahead.length - ROWS),
    tomorrow:
      ahead.length > 0 || next === undefined ? null : { ...print(next), allDay: next.allDay },
    link: WIDGET_TODAY_LINK,
  };
}

/**
 * The widget's readings from `nowMs` on: one now, one at every start and end still to come today
 * and tomorrow, and one at each of the next two midnights.
 *
 * A start turns `NEXT` into `NOW`, an end drops the event, and a midnight turns the day over, so
 * a phone that never opens Kairos still drops an event once it has ended. Past the second
 * midnight the last reading stands until Kairos lays down a new timeline.
 */
export function widgetTimeline(
  events: readonly StoredEvent[],
  nowMs: number,
  options: WidgetOptions,
): WidgetEntry[] {
  const { timeZone } = options;
  const tomorrow = nextDay(startOfDay(nowMs, timeZone), timeZone);
  const dayAfter = nextDay(tomorrow, timeZone);
  const changes = new Set<number>([nowMs, tomorrow, dayAfter]);
  for (const event of occurrencesIn(events, nowMs, dayAfter, timeZone)) {
    if (event.allDay) continue;
    for (const ms of [event.startMs, event.endMs]) {
      if (ms > nowMs && ms < dayAfter) changes.add(ms);
    }
  }
  return [...changes]
    .sort((a, b) => a - b)
    .map((atMs) => ({ atMs, day: widgetDay(events, atMs, options) }));
}

/**
 * The reading a timeline holds for `nowMs`: the last one laid down at or before it. A clock set
 * back before the first is given the first, and an empty timeline gives `null`.
 */
export function currentWidgetDay(entries: readonly WidgetEntry[], nowMs: number): WidgetDay | null {
  let current = entries[0]?.day ?? null;
  for (const entry of entries) {
    if (entry.atMs > nowMs) break;
    current = entry.day;
  }
  return current;
}

/**
 * When the reading next changes after `nowMs`: the next start, end or midnight, or `null` once the
 * timeline has run out. Android, which has no timeline, sets an alarm for it (#827).
 */
export function nextWidgetChange(entries: readonly WidgetEntry[], nowMs: number): number | null {
  return entries.find((entry) => entry.atMs > nowMs)?.atMs ?? null;
}

function startOfDay(ms: number, timeZone: string): number {
  const at = instantToZoned(ms, timeZone);
  return zonedToInstant({ ...at, hour: 0, minute: 0, second: 0 }, timeZone);
}

/** The next local midnight: a day of 23 or 25 hours across a DST change is still one day. */
function nextDay(midnight: number, timeZone: string): number {
  const at = instantToZoned(midnight + 36 * 3_600_000, timeZone);
  return zonedToInstant({ ...at, hour: 0, minute: 0, second: 0 }, timeZone);
}
