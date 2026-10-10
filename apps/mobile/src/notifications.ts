/**
 * Reminders on a phone: the one file in the client that talks to the notification system.
 *
 * **There is a `notifications.web.ts` beside this, and Metro picks between them by platform.**
 * `expo-notifications` cannot schedule anything in a browser — its scheduler is a stub there and
 * `scheduleNotificationAsync` throws — and merely importing it runs a device-push-token
 * registration that writes to `localStorage` for no purpose. A platform extension keeps it out
 * of the web bundle entirely, which is cheaper and more honest than a runtime branch inside a
 * module the browser has already loaded.
 *
 * Everything above this file is platform-free: `reminders.ts` decides *what* to schedule and
 * `reminder-scheduler.tsx` decides *when*, so what is left here is the call itself.
 */
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { AlarmChannel } from '../modules/alarm-channel';
import type { NotificationsApi, PlannedReminder, ReminderPermission } from './reminders';
import type { RadarNotice } from './radar-notices';

/**
 * The Android channel every alert is posted to.
 *
 * Android 8 and later files notifications by channel and lets a person mute one without muting
 * the app; an app that declares none gets a "Miscellaneous" bucket it does not control. One
 * channel, named for what it carries, is what makes "turn off event alerts but keep everything
 * else" a thing the OS can offer.
 *
 * **An alert makes its sound and does not vibrate** (#97). Vibration is the alarm's alone: the
 * owner's split is that the editor's Alarm switch on means the phone vibrates, and off means only
 * the sound of the alerts that are set. A channel's vibration is fixed at creation, so this is a
 * new id with vibration off, and `event-alerts`, which left it to the phone's default, is deleted.
 */
const CHANNEL_ID = 'event-alerts-v2';

/** The alert channel before #97, named only so it can be taken away — see the alarm list below. */
const RETIRED_CHANNEL_IDS = ['event-alerts'];

/**
 * The channel an **alarm** is posted to (#49) — a second bucket, not a louder setting.
 *
 * **A channel is immutable once Android has created it.** Importance, sound and audio attributes
 * are fixed at creation and every later edit is silently ignored, which is the same class of
 * quiet failure as the inexact-alarm bug: nothing throws, and the alarm simply behaves like a
 * notification. So an alarm cannot be the alert channel turned up — it has to be its own channel
 * from the first launch, and the two are separate here for that reason before any aesthetic one.
 *
 * **An alarm is silent: it vibrates and plays no tone at all** — the owner's decision on
 * device-pass run 3. It is still created natively, in `modules/alarm-channel`, and that module
 * says why: `audioAttributes` is the one field `expo-notifications` does not expose, and
 * `USAGE_ALARM` is what the phone's Do Not Disturb policy reads.
 *
 * **What the channel does is then the owner's to change, and this app does not hold it.** Every
 * channel has a settings screen in the phone's own notification settings, offering a sound, a
 * vibration switch and lock-screen visibility. `openAlarmSettings` opens it.
 */
const ALARM_CHANNEL_ID = 'event-alarms-v3';

/** What the phone calls it, on the channel's own row in the system settings. */
const ALARM_CHANNEL_NAME = 'Event alarms';

/**
 * Every alarm channel a previous build made, kept named here only so they can be taken away.
 *
 * A channel cannot be corrected: every field but the name is fixed at creation, and **Android
 * restores a deleted channel's old settings if one with the same id is made again**. So each
 * change of what an alarm *is* costs an id, and each retired id has to keep being deleted or the
 * phone is left with two or three rows called `Event alarms`, all but one of them inert.
 *
 * - `event-alarms` rang with the default *notification* sound (the first alarm build).
 * - `event-alarms-v2` rang with the phone's alarm tone, before run 3 asked for silence.
 *
 * All only ever existed on the P2 dev builds. Delete this list once those phones are past them.
 */
const RETIRED_ALARM_CHANNEL_IDS = ['event-alarms', 'event-alarms-v2'];

const APPLICATION_ID = 'app.kairos.client';

/**
 * The radar's own channel (#548), so "turn off radar alerts but keep event alerts" is a thing the
 * phone can offer. Default importance: a problem weeks out is worth a notification, not a banner
 * over whatever the person is doing.
 */
const RADAR_CHANNEL_ID = 'radar-alerts';

/** A radar notification is found again by its alert's id. */
const radarIdentifier = (id: string) => `radar:${id}`;

/**
 * What to do with an alert that arrives while Kairos is open.
 *
 * Set at module scope because the OS asks for the answer at delivery time, which may be before
 * any component has mounted. A banner and a sound, and no badge: a badge counts things waiting
 * to be dealt with, and an event alert is not an inbox.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export const notifications: NotificationsApi = {
  async readPermission() {
    return statusOf(await Notifications.getPermissionsAsync());
  },

  async requestPermission() {
    return statusOf(await Notifications.requestPermissionsAsync());
  },

  /**
   * The app's own row in the phone's notification settings (#97).
   *
   * `Linking.openSettings()` rather than an Android-only intent: both platforms have this screen
   * and both reach it the same way, and the one case it does not cover — the browser — has its
   * own file. It is the only route left once `canAskAgain` is false.
   */
  async openNotificationSettings() {
    await Linking.openSettings();
  },

  // Android alone. iOS files notifications by category rather than channel and has no screen
  // like this one; the browser has neither. Read by the Settings screen, which does not offer a
  // row it cannot deliver.
  hasAlarmChannelSettings: Platform.OS === 'android',

  // Android alone, and the same expression as the line above rather than derived from it: one
  // says there is a channel screen to open, the other says an alarm exists to be set, and they
  // would come apart the day iOS gets the critical-alert entitlement (which has no channel
  // screen either way).
  deliversAlarms: Platform.OS === 'android',

  /**
   * Open the phone's own settings for the alarm channel.
   *
   * **The channel is created first, and that is not defensive.** It is created lazily — only
   * once the calendar actually holds an alarm — so on a phone that has never had one there is
   * nothing for Android to show, and the intent lands on an empty screen. Pressing the row is
   * asking for the channel, so making it is part of answering.
   */
  async openAlarmChannelSettings() {
    if (Platform.OS !== 'android') return;
    await ensureAlarmChannel();
    await Linking.sendIntent('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
      { key: 'android.provider.extra.APP_PACKAGE', value: APPLICATION_ID },
      { key: 'android.provider.extra.CHANNEL_ID', value: ALARM_CHANNEL_ID },
    ]);
  },

  async presentRadar(notices: readonly RadarNotice[]) {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(RADAR_CHANNEL_ID, {
        name: 'Radar',
        importance: Notifications.AndroidImportance.DEFAULT,
        enableVibrate: false,
      });
    }
    for (const notice of notices) {
      await Notifications.scheduleNotificationAsync({
        identifier: radarIdentifier(notice.id),
        content: { title: notice.title, body: notice.body, data: { radar: true } },
        // Shown now, not scheduled: on Android, on the radar's channel.
        trigger: Platform.OS === 'android' ? { channelId: RADAR_CHANNEL_ID } : null,
      });
    }
  },

  async withdrawRadar(ids: readonly string[]) {
    for (const id of ids) await Notifications.dismissNotificationAsync(radarIdentifier(id));
  },

  onRadarOpened(listener: () => void) {
    return onPressed((data) => data?.radar === true, listener);
  },

  async pushToken() {
    try {
      // The project id is read from the build's own config (`extra.eas.projectId`).
      const { data } = await Notifications.getExpoPushTokenAsync();
      return { token: data, platform: Platform.OS === 'ios' ? 'ios' : 'android' };
    } catch {
      return null;
    }
  },

  // Sent by the API for a new version of a feed this account subscribes to (ADR-031).
  onScheduleChanged(listener: () => void) {
    return onPressed((data) => data?.kind === 'published_schedule', listener);
  },

  async replaceScheduled(reminders: readonly PlannedReminder[]) {
    if (Platform.OS === 'android') {
      for (const retired of RETIRED_CHANNEL_IDS) {
        await Notifications.deleteNotificationChannelAsync(retired);
      }
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Event alerts',
        importance: Notifications.AndroidImportance.HIGH,
        enableVibrate: false,
      });

      // Created only when the calendar actually contains one. A channel is a permanent row in
      // the phone's own settings from the moment it exists, and a person who never asks for an
      // alarm should not have to read about one there — the same reasoning that keeps the app
      // to a single named channel rather than a bucket per kind of event.
      if (reminders.some((reminder) => reminder.alarm)) await ensureAlarmChannel();
    }

    // Everything, then the plan — `reminders.ts` says why this is a replacement rather than a
    // diff. The cancel is first so a deleted event's alert cannot survive the gap.
    await Notifications.cancelAllScheduledNotificationsAsync();

    for (const reminder of reminders) {
      await Notifications.scheduleNotificationAsync({
        identifier: reminder.key,
        content: {
          title: reminder.title,
          body: reminder.body,
          data: { eventId: reminder.eventId },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(reminder.fireAtMs),
          // Android-only, and ignored on iOS — where an alarm is not expressible at all without
          // the critical-alert entitlement Apple grants case by case (#49). The flag is stored
          // and honoured on the target that can honour it, rather than refused on both.
          channelId: reminder.alarm ? ALARM_CHANNEL_ID : CHANNEL_ID,
        },
      });
    }
  },
};

/**
 * Call `listener` when a notification whose data `matches` is pressed. The press that launched
 * the app happened before anything was listening, so it is read back too, and cleared only by
 * the listener it was for.
 */
function onPressed(
  matches: (data: Record<string, unknown> | undefined) => boolean,
  listener: () => void,
): () => void {
  const opened = (response: Notifications.NotificationResponse | null) => {
    if (response === null || !matches(response.notification.request.content.data)) return false;
    listener();
    return true;
  };
  void Notifications.getLastNotificationResponseAsync().then((response) => {
    if (opened(response)) void Notifications.clearLastNotificationResponseAsync();
  });
  const subscription = Notifications.addNotificationResponseReceivedListener(opened);
  return () => subscription.remove();
}

/**
 * Create the alarm channel if the phone has not got one, and clear away the one that was wrong.
 *
 * Android ignores every field of a channel that already exists, which is the immutability the
 * two channels exist because of — so this is safe to call as often as it is convenient, and a
 * person who has retuned the alarm's sound or turned its vibration off keeps that.
 *
 * The deletes run first and every time. They are a no-op once the old channels are gone, which
 * on any one phone is after the first call, and that is cheaper than remembering whether it ran.
 */
async function ensureAlarmChannel(): Promise<void> {
  for (const retired of RETIRED_ALARM_CHANNEL_IDS) {
    await Notifications.deleteNotificationChannelAsync(retired);
  }
  await AlarmChannel?.ensureAlarmChannel(ALARM_CHANNEL_ID, ALARM_CHANNEL_NAME);
}

/**
 * The OS's answer, in this app's three words.
 *
 * `canAskAgain` is what separates the two kinds of "no": a person who has not been asked yet can
 * be, and one who has said no has to be sent to the system settings instead. Reporting both as
 * `denied` would put an Allow button in front of someone it can no longer help.
 */
function statusOf(permission: Notifications.NotificationPermissionsStatus): ReminderPermission {
  if (permission.granted) return 'granted';
  return permission.canAskAgain ? 'undetermined' : 'denied';
}
