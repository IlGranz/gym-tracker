package expo.modules.workoutnotification

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat

/**
 * Foreground service that owns the workout notification while a workout is
 * in progress. It keeps the app process (and its JS) alive in the background,
 * so the notification buttons and the countdown keep working.
 */
class WorkoutService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    starting = false
    // Started with startForegroundService: startForeground must be called even when there is
    // nothing to show any more (the app came back, the workout ended), or Android kills the app.
    val notification = WorkoutNotification.build(this) ?: WorkoutNotification.placeholder(this)
    try {
      ServiceCompat.startForeground(
        this,
        WorkoutNotification.NOTIFICATION_ID,
        notification,
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
      )
      running = true
      if (!WorkoutNotification.shouldShow(this)) {
        // A stop was asked while the service was starting: it was left to us.
        stopSelf()
        return START_NOT_STICKY
      }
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
    starting = false
    // While the service is in the foreground Android ignores cancel() for its notification,
    // so stopping it from the app (app back on screen, workout over) could leave the
    // notification behind: take it down here, once the service lets go of it.
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    if (!WorkoutNotification.shouldShow(this)) {
      NotificationManagerCompat.from(this).cancel(WorkoutNotification.NOTIFICATION_ID)
    }
    super.onDestroy()
  }

  companion object {
    @Volatile var running = false

    /** startForegroundService was called and onStartCommand has not run yet. */
    @Volatile var starting = false
  }
}
