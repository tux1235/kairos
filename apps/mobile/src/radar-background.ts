/**
 * The radar while Kairos is closed (D-5, #548): a background task the OS runs now and then, which
 * syncs, scans and notifies.
 *
 * **A background task, not the next open** (owner, 2026-10-09, on #548). The issue's point is to
 * hear about a problem before opening the app, so the scan has to run without it. When it runs is
 * the OS's: Android's WorkManager every `MINIMUM_INTERVAL_MINUTES` at best, and iOS's
 * BGTaskScheduler whenever it judges the phone idle enough, often hours apart and never after
 * the app has been swiped away. While the app is open the board's quarter-hour scan does the same
 * work (`radar-notices.ts`), and the two share one list of what has been told.
 *
 * **Each run brings the calendar up to date first.** An event added on another device reaches
 * this one only by sync. So a signed-in device connects to PowerSync for up to
 * `SYNC_WAIT_MS`, reads SQLite, and disconnects. It does not disconnect a connection the app
 * itself holds, which is the case on Android when the app is in the background but still alive.
 * A device that has never had an account reads its local calendar, and one signed out reads the
 * SQLite it kept, as the board does (`calendar-events.ts`).
 *
 * **It also moves the Live Activity on** (#719): onto the next event, or ended, as iOS allows
 * from the background. On a plan without the radar that part still runs, on the calendar as the
 * device holds it, without a sync.
 *
 * The zone is the phone's. The account's is read with the profile, which needs the network and
 * the app's providers; for a person whose phone and account agree, that is the same zone.
 *
 * `TaskManager.defineTask` runs when this module is imported, which the bundle's entry
 * (`index.ts`) does before the router, so the task exists when the OS asks for it on a launch
 * with no screen. Such a launch renders no root, so an import under `app/` would never run on it.
 * The web target has `radar-background.web.ts` instead.
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { SyncStreamConnectionMethod } from '@powersync/react-native';
import { supabaseClient } from './auth/supabase';
import { deviceTimeZone } from './device-time-zone';
import { locks, readCachedEntitlements } from './entitlements';
import { ownEvents, shownEvents, withOverlays } from './calendar-store';
import { readEvents } from './event-storage';
import { liveActivityAt } from './live-activity';
import { feedLiveActivity, liveActivitySupported } from './live-activity-feed';
import { notifications } from './notifications';
import { noticeStoredCalendar, type StoredCalendar } from './radar-notices';
import { readSettings } from './settings-storage';
import { createConnector, syncEndpoint } from './sync/connector';
import { defaultCalendarId, readCalendars, readSyncedEvents } from './sync/event-store';
import { powerSync } from './sync/system';

export const RADAR_TASK = 'kairos-radar-scan';

/** WorkManager's floor, and what is asked for. */
const MINIMUM_INTERVAL_MINUTES = 15;

/** How long a run waits for the sync before scanning what it has. iOS gives a task ~30 s. */
const SYNC_WAIT_MS = 20_000;

TaskManager.defineTask(RADAR_TASK, async () => {
  try {
    await scanInBackground();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Ask the OS to run the scan. Once per launch; asking again changes nothing. */
export async function registerRadarTask(): Promise<void> {
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) {
      return;
    }
    await BackgroundTask.registerTaskAsync(RADAR_TASK, {
      minimumInterval: MINIMUM_INTERVAL_MINUTES,
    });
  } catch {
    // Background work refused (Low Power Mode, a restricted phone): the board still scans.
  }
}

async function scanInBackground(): Promise<void> {
  // The radar is Personal (#717): on a plan without it the background stays as quiet as the board.
  const radar = !locks(await readCachedEntitlements(), 'conflict_radar');
  const settings = await readSettings();
  // The Live Activity (#719) is moved on here too, with Kairos closed. It reads the calendar on
  // the device but doesn't sync: a sync is the radar's, and the radar is a plan's.
  const live = liveActivitySupported && settings.liveActivity;
  if (!radar && !live) return;
  const timeZone = deviceTimeZone();
  const [permission, calendar] = await Promise.all([
    notifications.readPermission(),
    readStoredCalendar(timeZone, radar),
  ]);
  // A calendar that couldn't be read is not an empty one: scanning it would take every
  // notification back, and the next run would tell them all again.
  if (calendar === null) return;
  if (live) {
    const { events, calendars } = calendar;
    const own = ownEvents(withOverlays(shownEvents(events, calendars), calendars));
    await feedLiveActivity(liveActivityAt(own, Date.now(), { timeZone }), false);
  }
  if (!radar) return;
  await noticeStoredCalendar(
    calendar,
    settings.freeTime.travelMinutes,
    timeZone,
    Date.now(),
    notifications,
    permission === 'granted',
  );
}

async function readStoredCalendar(timeZone: string, sync: boolean): Promise<StoredCalendar | null> {
  const client = supabaseClient();
  if (client !== null && syncEndpoint() !== undefined) {
    const db = powerSync();
    const session = (await client.auth.getSession()).data.session;
    const ours =
      sync && session !== null && !db.currentStatus.connected && !db.currentStatus.connecting;
    try {
      if (ours) {
        const since = Date.now();
        await db.connect(createConnector({ supabase: client, onWriteDiscarded: () => {} }), {
          connectionMethod: SyncStreamConnectionMethod.WEB_SOCKET,
        });
        await settled(db, since);
      }
      if (session !== null || (await defaultCalendarId(db)) !== null) {
        const [{ events }, calendars] = await Promise.all([
          readSyncedEvents(db, timeZone),
          readCalendars(db),
        ]);
        return { events, calendars };
      }
    } finally {
      if (ours) await db.disconnect();
    }
  }
  const events = await readEvents();
  return events === null ? null : { events, calendars: [] };
}

/**
 * A sync finished since `since`, or `SYNC_WAIT_MS` gone: then the scan reads what it has.
 * Connected and not downloading is not enough: that holds the moment the socket opens, before
 * the server has sent anything, and a scan then reads the calendar from before the sync.
 */
export async function settled(db: ReturnType<typeof powerSync>, since: number): Promise<void> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), SYNC_WAIT_MS);
  try {
    await db.waitForStatus(
      (status) => (status.lastSyncedAt?.getTime() ?? 0) >= since,
      abort.signal,
    );
  } catch {
    // Timed out or offline: what is on the device is still worth scanning.
  } finally {
    clearTimeout(timer);
  }
}
