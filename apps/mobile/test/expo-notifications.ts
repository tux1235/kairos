/**
 * A stand-in for `expo-notifications`, aliased in by `vitest.config.ts`.
 *
 * The real package is a native module: its scheduler exists on iOS and Android and is a stub in
 * a browser, so under jsdom every call would either throw or do nothing — and "did nothing"
 * looks exactly like a scheduler that was never asked. What is substituted is only the
 * *platform*: `src/notifications.ts` still does the whole of its own work, so a wrong trigger, a
 * missing cancel or an unread permission is still a failing test.
 *
 * `notificationState` is the seam the tests read. It is reset per test by `test/setup.ts`, for
 * the reason `localStorage` is: a module lives for the whole file, and a notification scheduled
 * in one test would still be pending in the next.
 */
export interface ScheduledRequest {
  identifier?: string;
  content: { title?: string | null; body?: string | null; data?: Record<string, unknown> };
  trigger: unknown;
}

export interface PermissionAnswer {
  granted: boolean;
  canAskAgain: boolean;
}

export const notificationState = {
  /** What is pending right now, in the order it was laid down. */
  scheduled: [] as ScheduledRequest[],
  /** How many times everything was cancelled — the plan is a replacement, so this counts. */
  cancels: 0,
  /** Whether the user was asked. A permission read must never ask on its own. */
  asked: false,
  /** What the OS answers today, and what it answers once asked. */
  permission: { granted: false, canAskAgain: true } as PermissionAnswer,
  onRequest: { granted: true, canAskAgain: false } as PermissionAnswer,
  /** Every Android channel created, by id, with what it was created with. */
  channels: {} as Record<string, Record<string, unknown>>,
  /** Every channel id deleted, in order. */
  deletedChannels: [] as string[],
  /**
   * What was shown at once rather than scheduled (#548): a trigger of `null` or a channel alone.
   * `cancelAllScheduledNotificationsAsync` leaves these, as the OS does.
   */
  presented: [] as ScheduledRequest[],
  /** Every identifier taken back from the notification centre, in order. */
  dismissed: [] as string[],
  /** The press that launched the app, and whoever is listening for the next. */
  lastResponse: null as NotificationResponse | null,
  responseListeners: [] as ((response: NotificationResponse) => void)[],
  /**
   * The device's Expo push token (#581), or why the phone gave none: an Android build without
   * Firebase throws rather than answering.
   */
  pushToken: 'ExponentPushToken[device]' as string | Error,
  reset() {
    this.pushToken = 'ExponentPushToken[device]';
    this.presented = [];
    this.dismissed = [];
    this.lastResponse = null;
    this.responseListeners = [];
    this.scheduled = [];
    this.cancels = 0;
    this.asked = false;
    this.channels = {};
    this.deletedChannels = [];
    this.permission = { granted: false, canAskAgain: true };
    this.onRequest = { granted: true, canAskAgain: false };
  },
};

export const AndroidImportance = { DEFAULT: 3, HIGH: 4 } as const;

export interface NotificationResponse {
  notification: { request: ScheduledRequest };
}

/** A person pressing a notification, as the OS would report it to the app. */
export function press(request: ScheduledRequest): void {
  const response = { notification: { request } };
  notificationState.lastResponse = response;
  for (const listener of notificationState.responseListeners) listener(response);
}

export async function getLastNotificationResponseAsync(): Promise<NotificationResponse | null> {
  return notificationState.lastResponse;
}

export async function clearLastNotificationResponseAsync(): Promise<void> {
  notificationState.lastResponse = null;
}

export function addNotificationResponseReceivedListener(
  listener: (response: NotificationResponse) => void,
): { remove: () => void } {
  notificationState.responseListeners.push(listener);
  return {
    remove: () => {
      notificationState.responseListeners = notificationState.responseListeners.filter(
        (it) => it !== listener,
      );
    },
  };
}

export async function dismissNotificationAsync(identifier: string): Promise<void> {
  notificationState.dismissed.push(identifier);
  notificationState.presented = notificationState.presented.filter(
    (it) => it.identifier !== identifier,
  );
}
export async function getExpoPushTokenAsync(): Promise<{ type: 'expo'; data: string }> {
  if (notificationState.pushToken instanceof Error) throw notificationState.pushToken;
  return { type: 'expo', data: notificationState.pushToken };
}

export const SchedulableTriggerInputTypes = { DATE: 'date' } as const;

export function setNotificationHandler(): void {}

export async function getPermissionsAsync(): Promise<PermissionAnswer> {
  return notificationState.permission;
}

export async function requestPermissionsAsync(): Promise<PermissionAnswer> {
  notificationState.asked = true;
  notificationState.permission = notificationState.onRequest;
  return notificationState.permission;
}

export async function setNotificationChannelAsync(
  id: string,
  channel: Record<string, unknown>,
): Promise<void> {
  notificationState.channels[id] = channel;
}

export async function deleteNotificationChannelAsync(id: string): Promise<void> {
  notificationState.deletedChannels.push(id);
}

export async function cancelAllScheduledNotificationsAsync(): Promise<void> {
  notificationState.cancels += 1;
  notificationState.scheduled = [];
}

export async function scheduleNotificationAsync(request: ScheduledRequest): Promise<string> {
  const now =
    request.trigger === null ||
    (typeof request.trigger === 'object' && !('date' in (request.trigger as object)));
  if (now) {
    notificationState.presented.push(request);
    return request.identifier ?? String(notificationState.presented.length);
  }
  notificationState.scheduled.push(request);
  return request.identifier ?? String(notificationState.scheduled.length);
}
