package app.kairos.widgetclock

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The Android widget's clock (#827): one alarm, at the next moment its reading changes.
 *
 * Android has no timeline to hand a widget, and the launcher redraws it every 30 minutes at best
 * (`updatePeriodMillis`), so with Kairos closed an event that started or ended could sit on the
 * widget for half an hour. This alarm sends the widget's provider the launcher's own update
 * broadcast at the next start, end or midnight, so `widget-task.android.ts` draws the reading for
 * that moment and sets the alarm for the one after.
 *
 * **One alarm, always replaced:** the same request code each time, so setting it again moves it
 * and `null` cancels it. **Not a wakeup alarm:** a widget no one is looking at needn't be drawn, so
 * a phone asleep at the change is redrawn the moment it wakes. **Exact when allowed:** Kairos
 * holds `USE_EXACT_ALARM` from Android 13; on 12 and 12L, where the owner can refuse
 * `SCHEDULE_EXACT_ALARM`, it falls back to an inexact alarm, which Android may hold a few minutes.
 */
class WidgetClockModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WidgetClock")

    AsyncFunction("redrawAt") { widgetName: String, atMs: Double? ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val alarms = context.getSystemService(AlarmManager::class.java) ?: return@AsyncFunction
      val redraw = redrawIntent(context, widgetName)
      when {
        atMs == null -> alarms.cancel(redraw)
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms() ->
          alarms.setExact(AlarmManager.RTC, atMs.toLong(), redraw)
        else -> alarms.set(AlarmManager.RTC, atMs.toLong(), redraw)
      }
    }
  }

  /**
   * The launcher's update, addressed to the widget's provider. `react-native-android-widget`'s
   * config plugin generates that provider as `<package>.widget.<widget name>`.
   */
  private fun redrawIntent(context: Context, widgetName: String): PendingIntent {
    val provider = ComponentName(context.packageName, "${context.packageName}.widget.$widgetName")
    val ids = AppWidgetManager.getInstance(context).getAppWidgetIds(provider)
    val intent = Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
      .setComponent(provider)
      .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
    return PendingIntent.getBroadcast(
      context,
      0,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
