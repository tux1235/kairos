/**
 * The radar's alerts as notifications on the device (D-5, #548): what is new since the last scan
 * becomes one notification each, and what has gone takes its notification back.
 *
 * **What has been seen is kept on the device** (`RADAR_SEEN_KEY`), as core's stable ids, and
 * compared by core's `diffRadarAlerts`. So the same problem found by the board's quarter-hour
 * scan and by the background task (`radar-background.ts`) is told once. A problem is new to the
 * device whether the person has looked at the radar or not: the board's count already says how
 * many there are, and a notification is for the one that has just appeared.
 *
 * **The first scan on a device tells nothing.** With no list kept yet, every problem the radar
 * finds would be new, and a person who installs the build would get a notification per clash in
 * their next sixty days. Those are on the board's count. The first scan only writes them down.
 *
 * **At most `MAX_NOTICES` at once.** A sync can bring many problems together, an imported
 * calendar say; the soonest three are told, and the rest are seen and counted on the board.
 *
 * Without permission nothing is shown, but the list is still kept, so allowing notifications
 * later doesn't bring a backlog.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { diffRadarAlerts } from '@kairos/core';
import type { IdentifiedAlert } from '@kairos/core';
import { describeRadarItem } from '@kairos/ui';
import type { RadarItem, RadarReading } from '@kairos/ui';
import { ownEvents, shownEvents, withOverlays } from './calendar-store';
import type { Calendar, StoredEvent } from './calendar-store';
import { scanBoardAlerts } from './radar';

/** Versioned like `kairos.events.v1`: a shape change is a new key. */
export const RADAR_SEEN_KEY = 'kairos.radar-seen.v1';

/** The most a single scan tells. */
export const MAX_NOTICES = 3;

export interface RadarNotice {
  /** Core's id, so the notification can be found again to take it back. */
  id: string;
  title: string;
  body: string;
}

/** What a scan does: notifications to show and take back, and the ids to keep. */
export interface RadarNoticePlan {
  present: RadarNotice[];
  withdraw: string[];
  seen: string[];
}

/** One notification, in the radar sheet's words: what, then when and the detail. */
export function noticeOf(item: RadarItem, reading: RadarReading): RadarNotice {
  const { when, headline, detail } = describeRadarItem(item, reading);
  return {
    id: item.id,
    title: headline,
    body: detail === null ? when : `${when}. ${detail}`,
  };
}

/** `seen` is `null` on a device that has never scanned. */
export function planRadarNotices(
  seen: readonly string[] | null,
  scan: { alerts: readonly IdentifiedAlert[]; items: readonly RadarItem[] },
  reading: RadarReading,
): RadarNoticePlan {
  const ids = scan.items.map((item) => item.id);
  if (seen === null) return { present: [], withdraw: [], seen: ids };
  const byId = new Map(scan.items.map((item) => [item.id, item]));
  const { appeared, resolved } = diffRadarAlerts(seen, scan.alerts);
  return {
    present: appeared
      .flatMap((alert) => {
        const item = byId.get(alert.id);
        return item === undefined ? [] : [item];
      })
      .sort((a, b) => a.atMs - b.atMs)
      .slice(0, MAX_NOTICES)
      .map((item) => noticeOf(item, reading)),
    withdraw: resolved,
    seen: ids,
  };
}

export async function readSeenAlerts(): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(RADAR_SEEN_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((id) => typeof id === 'string') ? parsed : null;
  } catch {
    return null;
  }
}

async function writeSeenAlerts(ids: readonly string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(RADAR_SEEN_KEY, JSON.stringify(ids));
  } catch {
    // Not kept: the next scan finds the same problems new and tells them again, which is the
    // failure a person notices least.
  }
}

/** How notifications are shown and taken back: `notifications.ts`, or a test's fake. */
export interface RadarNotifier {
  presentRadar: (notices: readonly RadarNotice[]) => Promise<void>;
  withdrawRadar: (ids: readonly string[]) => Promise<void>;
}

/**
 * One scan's notifications. The board calls it after each scan, and so does the background task.
 * Scans that overlap are told in turn, so two never read the same list and both tell it.
 */
let running: Promise<void> = Promise.resolve();
export function noticeRadar(
  scan: { alerts: readonly IdentifiedAlert[]; items: readonly RadarItem[] },
  reading: RadarReading,
  notifier: RadarNotifier,
  canNotify: boolean,
): Promise<void> {
  running = running
    .catch(() => {})
    .then(async () => {
      const plan = planRadarNotices(await readSeenAlerts(), scan, reading);
      try {
        if (plan.withdraw.length > 0) await notifier.withdrawRadar(plan.withdraw);
        if (canNotify && plan.present.length > 0) await notifier.presentRadar(plan.present);
      } finally {
        await writeSeenAlerts(plan.seen);
      }
    });
  return running.catch(() => {});
}

/** The calendar as the device stores it, read without the app's providers. */
export interface StoredCalendar {
  events: StoredEvent[];
  calendars: readonly Calendar[];
}

/**
 * The board's radar over a calendar read from storage, and its notifications: the whole of the
 * background task's work (`radar-background.ts`). The events are the board's own: a hidden
 * calendar's and an overlay's left out. With no account addresses to hand, an invitation reads
 * as unknown, which only changes the fixes, never what is told.
 */
export function noticeStoredCalendar(
  calendar: StoredCalendar,
  travelMinutes: number,
  timeZone: string,
  nowMs: number,
  notifier: RadarNotifier,
  canNotify: boolean,
): Promise<void> {
  const own = ownEvents(
    withOverlays(shownEvents(calendar.events, calendar.calendars), calendar.calendars),
  );
  const scan = scanBoardAlerts({
    events: own,
    writable: (event) =>
      calendar.calendars.find((it) => it.id === event.calendarId)?.writable !== false,
    ownAddresses: [],
    // A notification says what's wrong; answering is done on the board.
    invitation: () => null,
    travelMinutes,
    timeZone,
    nowMs,
  });
  return noticeRadar(scan, { timeZone }, notifier, canNotify);
}
