/**
 * Where the widgets' timeline goes (#718). The web target has no home screen, so nowhere: the
 * phones have `widget-feed.ios.ts` and `widget-feed.android.ts`.
 */
import type { WidgetEntry } from './widget-day';

export async function feedWidgets(_entries: readonly WidgetEntry[]): Promise<void> {}
