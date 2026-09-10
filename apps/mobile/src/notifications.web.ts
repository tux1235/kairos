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
  // Not a throw and not a warning: this is the ordinary state of the web target, and the alerts
  // themselves are still saved on the event. Nothing has gone wrong.
  replaceScheduled: async () => {},
  // No channels, so no channel settings, so no row on the Settings screen offering to open one
  // (#49). The browser cannot sound an alarm any more than it can raise a notification.
  hasAlarmChannelSettings: false,
  openAlarmChannelSettings: async () => {},
  // Not `alert` either: on the phone that word means the alerts still arrive, in the ordinary
  // voice. Here nothing arrives at all, so there is nothing to say about how — and the
  // Notifications row above already says that much.
  alarmDelivery: 'none',
};
