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
  reset() {
    this.scheduled = [];
    this.cancels = 0;
    this.asked = false;
    this.channels = {};
    this.deletedChannels = [];
    this.permission = { granted: false, canAskAgain: true };
    this.onRequest = { granted: true, canAskAgain: false };
  },
};

export const AndroidImportance = { HIGH: 4 } as const;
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
  notificationState.scheduled.push(request);
  return request.identifier ?? String(notificationState.scheduled.length);
}
