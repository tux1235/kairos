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
import { Platform } from 'react-native';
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
 * **The id carries the sound**, which is why it is not simply `event-alarms`. When Kairos ships a
 * choice of alarm sounds, each one needs a channel of its own for exactly the immutability
 * reason above — a sound cannot be swapped on a channel that already exists — so the naming
 * scheme has to have room for that on the day it arrives rather than after a device has already
 * created the un-suffixed one and pinned it.
 *
 * The upside of two channels is the user's, not ours: Android's own settings then let a person
 * silence event alerts while keeping alarms, or the reverse, without silencing Kairos.
 */
const ALARM_CHANNEL_ID = 'event-alarms-default';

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
      if (reminders.some((reminder) => reminder.alarm)) {
        await Notifications.setNotificationChannelAsync(ALARM_CHANNEL_ID, {
          name: 'Event alarms',
          // MAX rather than HIGH: this is the one the user said they cannot miss.
          importance: Notifications.AndroidImportance.MAX,
          // **This is what makes it an alarm rather than a loud notification.** Posting on the
          // alarm stream is what carries it through a silenced ringer and through Do Not
          // Disturb, whose default policy allows alarms — and it does so without `bypassDnd`,
          // which needs a special access the user has to grant on a system screen and which
          // Android ignores in silence when they have not. Someone who has gone out of their way
          // to disallow alarms in DND has said something we should hear.
          audioAttributes: {
            usage: Notifications.AndroidAudioUsage.ALARM,
            contentType: Notifications.AndroidAudioContentType.SONIFICATION,
          },
          enableVibrate: true,
          vibrationPattern: ALARM_VIBRATION,
        });
      }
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
