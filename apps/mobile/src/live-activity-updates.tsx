/**
 * Keeps the Live Activity on the next event while Kairos is open (#719).
 *
 * Beside `WidgetUpdates`, above the tabs, and for the same reason: an event edited anywhere
 * changes what's next. It draws nothing and gates nothing.
 *
 * It looks again on every change to the calendar or the setting, whenever Kairos comes back to
 * the front, and once a minute while it's there, which is how an event an hour away is caught as
 * its hour opens. Only a look made in front may start an activity (`live-activity-feed.ios.ts`).
 */
import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useSettings } from './calendar-settings';
import { ownEvents, shownEvents, useCalendarStore, withOverlays } from './calendar-store';
import { useHomeTimeZone } from './home-time-zone';
import { liveActivityAt } from './live-activity';
import { feedLiveActivity } from './live-activity-feed';

const MINUTE_MS = 60_000;

export function LiveActivityUpdates() {
  const store = useCalendarStore();
  const homeTimeZone = useHomeTimeZone();
  const { liveActivity } = useSettings();
  const [tick, setTick] = useState(0);
  // What the widget shows, for the same reason: "what am I doing next" is the person's own.
  const own = useMemo(
    () => ownEvents(withOverlays(shownEvents(store.events, store.calendars), store.calendars)),
    [store.events, store.calendars],
  );

  useEffect(() => {
    const look = () => setTick((count) => count + 1);
    const minute = setInterval(look, MINUTE_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') look();
    });
    return () => {
      clearInterval(minute);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!store.ready) return;
    const next = liveActivity ? liveActivityAt(own, Date.now(), { timeZone: homeTimeZone }) : null;
    void feedLiveActivity(next, AppState.currentState === 'active');
  }, [store.ready, own, homeTimeZone, liveActivity, tick]);

  return null;
}
