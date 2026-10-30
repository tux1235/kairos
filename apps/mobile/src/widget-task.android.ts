/**
 * The launcher asking for the Android widget (#718): when it is placed, resized, and every half
 * hour. It is drawn from the stored timeline's reading for now (`widget-feed.android.ts`).
 *
 * Registered from the bundle's entry, before the router, like the radar's task: the launcher runs
 * it with Kairos closed, when no screen is ever rendered.
 */
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { readWidgetDay } from './widget-feed.android';
import { drawDay } from './widgets/day-widget.android';

registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  renderWidget(drawDay(await readWidgetDay(Date.now()), widgetInfo));
});
