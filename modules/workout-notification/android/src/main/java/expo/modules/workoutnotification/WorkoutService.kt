package expo.modules.workoutnotification

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat

/**
 * Foreground service that owns the workout notification while a workout is
 * in progress. It keeps the app process (and its JS) alive in the background,
 * so the notification buttons and the countdown keep working.
 */
class WorkoutService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = WorkoutNotification.build(this)
    if (notification == null) {
      stopSelf()
      return START_NOT_STICKY
    }
    try {
      ServiceCompat.startForeground(
        this,
        WorkoutNotification.NOTIFICATION_ID,
        notification,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
      )
      running = true
      WorkoutNotification.render(this)
    } catch (e: Exception) {
      // Not allowed right now (e.g. started from the background): fall back
      // to a plain notification.
      running = false
      stopSelf()
      WorkoutNotification.render(this)
    }
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // App swiped away from the recents: the JS that drives the notification is gone.
    WorkoutNotification.hide(this)
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  companion object {
    @Volatile var running = false
  }
}
