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
import type { NotificationsApi, PlannedReminder, ReminderPermission } from './reminders';

/**
 * The Android channel every alert is posted to.
 *
 * Android 8 and later files notifications by channel and lets a person mute one without muting
 * the app; an app that declares none gets a "Miscellaneous" bucket it does not control. One
 * channel, named for what it carries, is what makes "turn off event alerts but keep everything
 * else" a thing the OS can offer.
 */
const CHANNEL_ID = 'event-alerts';

/**
 * The channel an **alarm** is posted to (#49) — a second bucket, not a louder setting.
 *
 * **A channel is immutable once Android has created it.** Importance, sound and audio attributes
 * are fixed at creation and every later edit is silently ignored, which is the same class of
 * quiet failure as the inexact-alarm bug: nothing throws, and the alarm simply behaves like a
 * notification. So an alarm cannot be the alert channel turned up — it has to be its own channel
 * from the first launch, and the two are separate here for that reason before any aesthetic one.
 *
 * **This is also where the alarm's sound lives, and it is the user's to set rather than ours.**
 * Every channel has a settings screen in the phone's own notification settings, and that screen
 * already offers the whole ringtone library, a vibration switch and lock-screen visibility. A
 * picker inside Kairos could only ever offer the few sounds the app bundled — a channel sound is
 * a `res/raw` resource, not a system URI — so it would be a shorter list, needing a channel per
 * sound to get round the immutability above, in place of one that is already there and complete.
 * `openAlarmSoundSettings` opens it.
 */
const ALARM_CHANNEL_ID = 'event-alarms';

/**
 * Insistent, and finite.
 *
 * Six half-second pulses rather than a pattern that repeats until dismissed: a notification
 * cannot be made to ring continuously without a full-screen intent, which is a Play-reviewed
 * permission and a different feature (#49 records what that would take). Promising an alarm that
 * will not stop, and shipping one that does, is the worse of the two failures.
 */
const ALARM_VIBRATION = [0, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500];

/**
 * The application id, which the intent that opens a channel's settings has to name.
 *
 * Written out here rather than read back from `expo-constants` at runtime. That module wants
 * `__DEV__` and a native module proxy, neither of which exists under the test harness, so
 * importing it to reach one string would put the whole reminders suite behind a shim of the RN
 * runtime. **A second copy of a value is only a problem when nothing notices they disagree**, so
 * `app-identity.test.ts` reads `app.json` and fails if this drifts from it — the same trade
 * `packages/contracts` already makes for its hand-written types.
 */
const APPLICATION_ID = 'app.kairos.client';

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

  // Android alone. iOS files notifications by category rather than channel and has no screen
  // like this one; the browser has neither. Read by the Settings screen, which does not offer a
  // row it cannot deliver.
  hasAlarmSoundSettings: Platform.OS === 'android',

  /**
   * Open the phone's own settings for the alarm channel, where its sound is chosen.
   *
   * **The channel is created first, and that is not defensive.** It is created lazily — only
   * once the calendar actually holds an alarm — so on a phone that has never had one there is
   * nothing for Android to show, and the intent lands on an empty screen. Pressing a row called
   * `Alarm sound` is asking for the channel, so making it is part of answering.
   */
  async openAlarmSoundSettings() {
    if (Platform.OS !== 'android') return;
    await ensureAlarmChannel();
    await Linking.sendIntent('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
      { key: 'android.provider.extra.APP_PACKAGE', value: APPLICATION_ID },
      { key: 'android.provider.extra.CHANNEL_ID', value: ALARM_CHANNEL_ID },
    ]);
  },

  async replaceScheduled(reminders: readonly PlannedReminder[]) {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Event alerts',
        importance: Notifications.AndroidImportance.HIGH,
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
 * Create the alarm channel, or leave the one already there exactly as it is.
 *
 * Android ignores every field of this call for a channel that exists, which is the immutability
 * the two channels exist because of — so this is safe to call as often as it is convenient, and
 * a person who has retuned the alarm's sound or turned its vibration off keeps that.
 */
async function ensureAlarmChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync(ALARM_CHANNEL_ID, {
    name: 'Event alarms',
    // MAX rather than HIGH: this is the one the user said they cannot miss.
    importance: Notifications.AndroidImportance.MAX,
    // **This is what makes it an alarm rather than a loud notification.** Posting on the alarm
    // stream is what carries it through a silenced ringer and through Do Not Disturb, whose
    // default policy allows alarms — and it does so without `bypassDnd`, which needs a special
    // access the user has to grant on a system screen and which Android ignores in silence when
    // they have not. Someone who has gone out of their way to disallow alarms in DND has said
    // something we should hear.
    audioAttributes: {
      usage: Notifications.AndroidAudioUsage.ALARM,
      contentType: Notifications.AndroidAudioContentType.SONIFICATION,
    },
    enableVibrate: true,
    vibrationPattern: ALARM_VIBRATION,
  });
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
