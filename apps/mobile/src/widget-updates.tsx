/**
 * Keeps the home-screen widgets up to date (#718).
 *
 * Above the tabs, like the reminder scheduler, because the widgets belong to the app rather than
 * to a screen: an event edited from search or from a notification changes the widget too. It
 * draws nothing and gates nothing.
 *
 * The whole timeline is laid down again whenever the calendar changes, and whenever Kairos comes
 * back to the front, so a phone that has been closed past the timeline's end (two midnights on)
 * is put right the moment it is opened.
 */
import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { ownEvents, shownEvents, useCalendarStore, withOverlays } from './calendar-store';
import { useHomeTimeZone } from './home-time-zone';
import { widgetTimeline } from './widget-day';
import { feedWidgets } from './widget-feed';

export function WidgetUpdates() {
  const store = useCalendarStore();
  const homeTimeZone = useHomeTimeZone();
  const [resumed, setResumed] = useState(0);
  // What the board shows, less other people's: the widget answers "what am I doing next".
  const own = useMemo(
    () => ownEvents(withOverlays(shownEvents(store.events, store.calendars), store.calendars)),
    [store.events, store.calendars],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setResumed((count) => count + 1);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!store.ready) return;
    void feedWidgets(widgetTimeline(own, Date.now(), { timeZone: homeTimeZone })).catch(() => {
      // A widget that misses one update shows the last timeline, which is still the right day;
      // the next change or resume lays it down again.
    });
  }, [store.ready, own, homeTimeZone, resumed]);

  return null;
}
