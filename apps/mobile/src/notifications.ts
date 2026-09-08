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
          channelId: CHANNEL_ID,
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
