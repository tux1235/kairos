/**
 * The Android widget's timeline (#718).
 *
 * Android has no timeline to hand over, so it is kept on the device and the widget is drawn from
 * it: now, by Kairos, then at each start, end and midnight by an alarm (`modules/widget-clock`,
 * #827), and every half hour by the launcher (`app.json`'s `updatePeriodMillis`). Each time,
 * `widget-task.android.ts` reads the reading for that moment and sets the alarm for the next.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { WidgetClock } from '../modules/widget-clock';
import { currentWidgetDay, nextWidgetChange } from './widget-day';
import type { WidgetDay, WidgetEntry } from './widget-day';
import { DAY_WIDGET, drawDay } from './widgets/day-widget.android';

const KEY = 'kairos.widget.v1';

export async function feedWidgets(entries: readonly WidgetEntry[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(entries));
  const now = Date.now();
  const day = currentWidgetDay(entries, now);
  await requestWidgetUpdate({ widgetName: DAY_WIDGET, renderWidget: (info) => drawDay(day, info) });
  await WidgetClock?.redrawAt(DAY_WIDGET, nextWidgetChange(entries, now));
}

/**
 * The reading for `nowMs` from the stored timeline, or `null` before Kairos has laid one down,
 * with the alarm set for the reading after it.
 */
export async function readWidgetDay(nowMs: number): Promise<WidgetDay | null> {
  try {
    const stored = await AsyncStorage.getItem(KEY);
    if (stored === null) return null;
    const entries = JSON.parse(stored) as WidgetEntry[];
    // A clock that can't be set still leaves the reading drawn, for the launcher's half hour.
    await WidgetClock?.redrawAt(DAY_WIDGET, nextWidgetChange(entries, nowMs)).catch(() => {});
    return currentWidgetDay(entries, nowMs);
  } catch {
    return null;
  }
}
