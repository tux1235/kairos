/**
 * The launcher asking for the Android widget (#718): when it is placed, resized, every half hour,
 * and when the widget's alarm goes off at a start, end or midnight (#827). It is drawn from the
 * stored timeline's reading for now, which also sets that alarm (`widget-feed.android.ts`).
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
