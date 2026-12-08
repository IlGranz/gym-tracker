package expo.modules.restsound

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Schedules the "rest finished" sound with AlarmManager, so it plays at the
 * right time even when the app is in the background or killed.
 */
object RestSound {
  private const val REQUEST_CODE = 4710

  private fun pendingIntent(context: Context): PendingIntent =
    PendingIntent.getBroadcast(
      context,
      REQUEST_CODE,
      Intent(context, RestSoundReceiver::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

  /** Plays the sound at [atMillis] (epoch ms), replacing any earlier schedule. */
  fun schedule(context: Context, atMillis: Long) {
    val alarms = context.getSystemService(AlarmManager::class.java) ?: return
    val pi = pendingIntent(context)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
      alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pi)
    } else {
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pi)
    }
  }

  fun cancel(context: Context) {
    context.getSystemService(AlarmManager::class.java)?.cancel(pendingIntent(context))
  }
}
