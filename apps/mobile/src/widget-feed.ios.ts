/**
 * The iOS widget's timeline (#718): handed to WidgetKit whole, so the widget steps from one
 * reading to the next with Kairos closed.
 */
import dayWidget from './widgets/day-widget.ios';
import type { WidgetEntry } from './widget-day';

export async function feedWidgets(entries: readonly WidgetEntry[]): Promise<void> {
  dayWidget.updateTimeline(
    entries.map((entry) => ({ date: new Date(entry.atMs), props: entry.day })),
  );
}
