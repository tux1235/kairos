/**
 * Reminders in a browser: there are none, and this says so rather than pretending.
 *
 * Metro resolves this file in place of `notifications.ts` on the web target. A browser can only
 * raise a notification while the page is open, or through a service worker and a push server —
 * neither of which Kairos has, and the second of which is Dev B's notification service at P5.
 * So nothing here schedules anything, and `unsupported` is what the Settings screen reads to
 * say plainly that alerts are kept with the event and delivered on the phone.
 *
 * It exists as a separate file rather than a branch inside the phone one so that
 * `expo-notifications` is never bundled for the web at all — importing it there runs a
 * device-push-token registration that writes to `localStorage` and can do nothing with it.
 */
import type { NotificationsApi } from './reminders';

export const notifications: NotificationsApi = {
  readPermission: async () => 'unsupported',
  requestPermission: async () => 'unsupported',
  // Nothing to open: the browser has no per-app notification screen this app could send anyone
  // to, and nothing here would be delivered if it had.
  openNotificationSettings: async () => {},
  // Not a throw and not a warning: this is the ordinary state of the web target, and the alerts
  // themselves are still saved on the event. Nothing has gone wrong.
  replaceScheduled: async () => {},
  // No channels, so no channel settings, so no row on the Settings screen offering to open one
  // (#49). The browser cannot sound an alarm any more than it can raise a notification.
  hasAlarmChannelSettings: false,
  openAlarmChannelSettings: async () => {},
  // No alarms, and no alerts either — see `replaceScheduled` above.
  deliversAlarms: false,
  // Nor the radar's (#548): the board's count is how the browser says it.
  presentRadar: async () => {},
  withdrawRadar: async () => {},
  onRadarOpened: () => () => {},
  // No push either (#581): a browser would need a service worker, and Kairos has none.
  pushToken: async () => null,
  onScheduleChanged: () => () => {},
};
