package app.kairos.alarmchannel

import android.app.NotificationChannel
import android.app.NotificationManager
import android.media.AudioAttributes
import android.os.Build
import android.provider.Settings
import androidx.annotation.RequiresApi
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The one notification channel Kairos cannot create from JavaScript (#49).
 *
 * `expo-notifications` can configure everything about a channel except the one field that makes
 * an alarm an alarm. Its `SoundResolver` turns the `sound` option into either a `res/raw`
 * resource of the app's own or, when the option is absent, `DEFAULT_NOTIFICATION_URI` — so from
 * JavaScript the only reachable sounds are ones we ship in the APK, and the phone's own alarm
 * tone is not among them. The first device build proved it: the channel came out with alarm
 * importance, alarm audio attributes and our vibration pattern, all correct, and rang with the
 * notification chime.
 *
 * That is what this module exists for and the whole of what it does. `DEFAULT_ALARM_ALERT_URI`
 * is an indirection rather than a file, so the channel opens on whatever the owner has chosen as
 * their alarm in the phone's settings, and Android's own per-channel settings screen offers them
 * the rest of the alarm library to change it to.
 *
 * **A channel is immutable once created.** Every field below is fixed the first time this runs
 * and silently ignored on every later call, which is why the whole of an alarm's character is
 * decided here in one place rather than tuned from the app.
 */
class AlarmChannelModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AlarmChannel")

    // Async to match the call it replaces, so the app still awaits the channel before it posts
    // to it or opens its settings screen.
    AsyncFunction("ensureAlarmChannel") { channelId: String, name: String ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        createAlarmChannel(channelId, name)
      }
    }
  }

  @RequiresApi(Build.VERSION_CODES.O)
  private fun createAlarmChannel(channelId: String, name: String) {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val manager = context.getSystemService(NotificationManager::class.java) ?: return

    val channel = NotificationChannel(channelId, name, NotificationManager.IMPORTANCE_MAX)
    channel.setSound(
      Settings.System.DEFAULT_ALARM_ALERT_URI,
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
    )
    channel.enableVibration(true)
    channel.vibrationPattern = ALARM_VIBRATION
    manager.createNotificationChannel(channel)
  }

  private companion object {
    /**
     * Insistent, and finite.
     *
     * Six half-second pulses rather than a pattern that repeats until dismissed: a notification
     * cannot be made to ring continuously without a full-screen intent, which is a Play-reviewed
     * permission and a different feature. Promising an alarm that will not stop, and shipping
     * one that does, is the worse of the two failures.
     */
    val ALARM_VIBRATION = longArrayOf(0, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500)
  }
}
