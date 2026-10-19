/**
 * The Android widget's timeline (#718).
 *
 * Android has no timeline to hand over, so it is kept on the device and the widget is drawn from
 * it: now, by Kairos, and every half hour by the launcher (`app.json`'s `updatePeriodMillis`,
 * Android's shortest), when `widget-task.android.tsx` reads the reading for that moment. So an
 * event that has ended drops off within half an hour with Kairos closed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { currentWidgetDay } from './widget-day';
import type { WidgetDay, WidgetEntry } from './widget-day';
import { DAY_WIDGET, drawDay } from './widgets/day-widget.android';

const KEY = 'kairos.widget.v1';

export async function feedWidgets(entries: readonly WidgetEntry[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(entries));
  const day = currentWidgetDay(entries, Date.now());
  await requestWidgetUpdate({ widgetName: DAY_WIDGET, renderWidget: (info) => drawDay(day, info) });
}

/** The reading for `nowMs` from the stored timeline, or `null` before Kairos has laid one down. */
export async function readWidgetDay(nowMs: number): Promise<WidgetDay | null> {
  try {
    const stored = await AsyncStorage.getItem(KEY);
    return stored === null ? null : currentWidgetDay(JSON.parse(stored) as WidgetEntry[], nowMs);
  } catch {
    return null;
  }
}
