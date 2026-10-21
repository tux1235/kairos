/**
 * Where the Live Activity goes (#719). Live Activities are iOS's alone, so on Android and the web
 * nowhere: the iPhone has `live-activity-feed.ios.ts`.
 */
import type { LiveActivityProps } from './live-activity';

/** Whether this platform has a Live Activity at all: Settings shows its switch only where it does. */
export const liveActivitySupported = false;

export async function feedLiveActivity(
  _next: LiveActivityProps | null,
  _canStart: boolean,
): Promise<void> {}
