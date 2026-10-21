/**
 * The Live Activity on the iPhone (#719): one at a time, moved from event to event.
 *
 * **Only a start needs Kairos in front.** iOS refuses to start an activity from the background
 * (and push-to-start waits on the APNs key), but it lets one be updated or ended there. So an
 * activity, once started, is **updated** to the next event rather than ended and started again,
 * and the radar's background task (`radar-background.ts`) can move it on or end it with Kairos
 * closed, whenever iOS runs that task.
 *
 * **A swipe away is respected.** iOS ends an activity the person dismisses. If the event it showed
 * is still the next one, it isn't started again; the next event is. That memory is this launch's.
 */
import type { LiveActivityProps } from './live-activity';
import nextEvent from './widgets/live-activity.ios';

export const liveActivitySupported = true;

/** What the running activity was last given: an unchanged one isn't sent again. */
let shown: LiveActivityProps | null = null;
/** One change at a time, so two calls in a row can't both find nothing running and start two. */
let queue: Promise<void> = Promise.resolve();

/** Show `next`, or end the activity on `null`. `canStart` is whether Kairos is in front. */
export function feedLiveActivity(next: LiveActivityProps | null, canStart: boolean): Promise<void> {
  queue = queue
    .then(() => feed(next, canStart))
    .catch(() => {
      // Live Activities off in iOS's settings, or an iOS before 16.2: there is nothing to show
      // them on, and the next change tries again.
    });
  return queue;
}

async function feed(next: LiveActivityProps | null, canStart: boolean): Promise<void> {
  const [running, ...extra] = nextEvent.getInstances();
  await Promise.all(extra.map((activity) => activity.end('immediate')));
  if (next === null) {
    await running?.end('immediate');
    shown = null;
    return;
  }
  // From the start on, iOS marks it stale, and the activity reads NOW.
  const staleDate = new Date(next.startMs);
  if (running !== undefined) {
    if (JSON.stringify(next) === JSON.stringify(shown)) return;
    await running.update(next, staleDate);
  } else {
    // Nothing running while this event was shown: the person swiped it away.
    if (!canStart || shown?.link === next.link) return;
    nextEvent.start(next, undefined, staleDate);
  }
  shown = next;
}
