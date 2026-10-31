import { requireOptionalNativeModule } from 'expo';

/**
 * The native side of the Android widget's clock (#827), and absent everywhere else: only
 * `widget-feed.android.ts` and `widget-task.android.ts` reach for it.
 */
export interface WidgetClockModule {
  /** Redraw the named widget at `atMs`, replacing any earlier alarm; `null` cancels it. */
  redrawAt: (widgetName: string, atMs: number | null) => Promise<void>;
}

export default requireOptionalNativeModule<WidgetClockModule>('WidgetClock');
