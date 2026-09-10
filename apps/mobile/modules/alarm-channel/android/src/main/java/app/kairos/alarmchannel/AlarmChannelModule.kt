package app.kairos.alarmchannel

import android.app.NotificationChannel
import android.app.NotificationManager
import android.media.AudioAttributes
import android.os.Build
import androidx.annotation.RequiresApi
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The alarm channel, and the one field of it JavaScript cannot reach (#49).
 *
 * **An alarm here is silent and insistent: it vibrates and plays nothing at all.** That is the
 * owner's decision, taken on device-pass run 3. The route they asked for first — firing into the
 * phone's own alarm app with the event's title — is not reachable: `AlarmClock.ACTION_SET_ALARM`
 * takes an hour and a minute but no date, so it cannot schedule an event more than a day out,
 * and an app cannot cancel an alarm it created, which the cancel-and-replace scheduler requires.
 *
 * **So why is this still native?** Only for `AudioAttributes`. `expo-notifications` can set a
 * channel's sound to `null` from JavaScript — its channel manager reads a null `sound` as "no
 * sound" — but `audioAttributes` is omitted from `NotificationChannelInput` and cannot be set
 * from there at all. `USAGE_ALARM` is what tells Android this channel is an alarm rather than a
 * notification, and it is kept even with no tone to play, because it is what the phone's own
 * Do Not Disturb policy reads. **If that ever stops being worth a native module, this whole
 * directory can go and `setNotificationChannelAsync` can do the rest.**
 *
 * **A channel is immutable once created.** Every field below is fixed the first time this runs
 * and silently ignored on every later call, which is why the whole of an alarm's character is
 * decided here in one place rather than tuned from the app — and why changing any of it means
 * retiring the channel id rather than editing the channel.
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
    // No tone, but still an alarm: a null URI is silence, and the attributes stay so that the
    // channel still declares itself USAGE_ALARM to the phone's Do Not Disturb policy.
    channel.setSound(
      null,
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
     * Insistent, and finite — and now the whole of what an alarm does.
     *
     * Six half-second pulses rather than a pattern that repeats until dismissed: a notification
     * cannot be made to ring continuously without a full-screen intent, which is a Play-reviewed
     * permission (granted by default only to calling and alarm apps, and revoked from calendars)
     * and a different feature. Promising an alarm that will not stop, and shipping one that does,
     * is the worse of the two failures.
     *
     * With the tone gone this pattern carries the alarm alone, so whether six pulses reads as an
     * alarm or as a long buzz is now a device-pass question with something riding on it.
     */
    val ALARM_VIBRATION = longArrayOf(0, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500)
  }
}
