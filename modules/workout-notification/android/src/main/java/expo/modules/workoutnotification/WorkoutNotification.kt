package expo.modules.workoutnotification

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * The ongoing workout notification, in two states:
 * - set: next set to do, with "Completa la serie";
 * - rest: countdown and progress bar, with "Salta", "-15s", "+15s".
 * When the rest ends it switches to the set state by itself.
 *
 * The state is kept in SharedPreferences so the buttons work even if the
 * module was recreated.
 */
object WorkoutNotification {
  const val NOTIFICATION_ID = 7301
  private const val CHANNEL_ID = "workout-live"
  private const val PREFS = "workout_notification"
  private const val KEY_STATE = "state"
  private const val KEY_PENDING = "pending_actions"
  private const val ACCENT = 0xFFF2CF3C.toInt()

  data class State(
    /** Next set to do; null when every set is done. */
    val setTitle: String?,
    val setText: String?,
    val canComplete: Boolean,
    /** Shown while resting (restEndAt in the future). */
    val restTitle: String?,
    val restText: String?,
    /** Epoch milliseconds; 0 = not resting. */
    val restEndAt: Long,
    /** Full rest length in seconds, for the progress bar. */
    val restDuration: Long,
  ) {
    fun resting(now: Long = System.currentTimeMillis()) = restEndAt > now

    fun toJson(): String = JSONObject()
      .put("setTitle", setTitle ?: JSONObject.NULL)
      .put("setText", setText ?: JSONObject.NULL)
      .put("canComplete", canComplete)
      .put("restTitle", restTitle ?: JSONObject.NULL)
      .put("restText", restText ?: JSONObject.NULL)
      .put("restEndAt", restEndAt)
      .put("restDuration", restDuration)
      .toString()

    companion object {
      fun fromJson(s: String): State? = try {
        val o = JSONObject(s)
        State(
          setTitle = o.optStringOrNull("setTitle"),
          setText = o.optStringOrNull("setText"),
          canComplete = o.optBoolean("canComplete"),
          restTitle = o.optStringOrNull("restTitle"),
          restText = o.optStringOrNull("restText"),
          restEndAt = o.optLong("restEndAt"),
          restDuration = o.optLong("restDuration"),
        )
      } catch (e: Exception) {
        null
      }

      private fun JSONObject.optStringOrNull(key: String): String? =
        if (isNull(key)) null else optString(key)
    }
  }

  private val handler = Handler(Looper.getMainLooper())
  private var tickContext: Context? = null
  private val tick = Runnable { tickContext?.let { render(it) } }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  fun show(context: Context, state: State) {
    save(context, state)
    if (!WorkoutService.running) {
      try {
        ContextCompat.startForegroundService(context, Intent(context, WorkoutService::class.java))
      } catch (e: Exception) {
        // Starting a foreground service from the background is not allowed:
        // a plain notification still works.
      }
    }
    render(context)
  }

  fun hide(context: Context) {
    save(context, null)
    handler.removeCallbacks(tick)
    context.stopService(Intent(context, WorkoutService::class.java))
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
  }

  fun skipRest(context: Context) {
    val s = load(context) ?: return
    save(context, s.copy(restEndAt = 0))
    render(context)
  }

  fun adjustRest(context: Context, deltaMs: Long) {
    val s = load(context) ?: return
    if (!s.resting()) return
    val now = System.currentTimeMillis()
    save(
      context,
      s.copy(
        restEndAt = maxOf(now + 1000, s.restEndAt + deltaMs),
        restDuration = maxOf(1L, s.restDuration + deltaMs / 1000),
      ),
    )
    render(context)
  }

  fun queuePendingAction(context: Context, action: String) {
    val prefs = prefs(context)
    val list = JSONArray(prefs.getString(KEY_PENDING, "[]"))
    list.put(action)
    prefs.edit().putString(KEY_PENDING, list.toString()).apply()
  }

  fun consumePendingActions(context: Context): List<String> {
    val prefs = prefs(context)
    val list = JSONArray(prefs.getString(KEY_PENDING, "[]"))
    prefs.edit().remove(KEY_PENDING).apply()
    return (0 until list.length()).map { list.getString(it) }
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  /** Posts the notification for the saved state, or removes it. */
  @SuppressLint("MissingPermission")
  fun render(context: Context) {
    handler.removeCallbacks(tick)
    val app = context.applicationContext
    val state = load(app)
    val notification = build(app)
    val manager = NotificationManagerCompat.from(app)
    if (state == null || notification == null) {
      manager.cancel(NOTIFICATION_ID)
      return
    }
    if (manager.areNotificationsEnabled()) {
      manager.notify(NOTIFICATION_ID, notification)
    }
    // While resting, refresh the progress bar every second and switch to the
    // set state when the time is up.
    val remaining = state.restEndAt - System.currentTimeMillis()
    if (remaining > 0) {
      tickContext = app
      handler.postDelayed(tick, minOf(1000L, remaining + 50))
    }
  }

  /** The notification for the saved state; null when there is nothing to show. */
  fun build(context: Context): Notification? {
    val state = load(context) ?: return null
    ensureChannel(context)
    val now = System.currentTimeMillis()

    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setColor(ACCENT)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(false)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    openAppIntent(context)?.let { builder.setContentIntent(it) }

    if (state.resting(now)) {
      val remaining = state.restEndAt - now
      val total = maxOf(1L, state.restDuration * 1000)
      // Collapsed: exercise and countdown. Expanded: also the next set.
      fun restViews(layout: Int) = RemoteViews(context.packageName, layout).apply {
        setTextViewText(R.id.wn_title, state.restTitle ?: "Recupero")
        setChronometer(R.id.wn_chrono, SystemClock.elapsedRealtime() + remaining, null, true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) setChronometerCountDown(R.id.wn_chrono, true)
        setProgressBar(R.id.wn_progress, 1000, (remaining * 1000 / total).toInt().coerceIn(0, 1000), false)
      }
      val big = restViews(R.layout.workout_notification_rest).apply {
        setTextViewText(R.id.wn_text, state.restText ?: "")
      }
      builder
        .setStyle(NotificationCompat.DecoratedCustomViewStyle())
        .setCustomContentView(restViews(R.layout.workout_notification_rest_small))
        .setCustomBigContentView(big)
        .setContentTitle(state.restTitle ?: "Recupero")
        .addAction(0, "Salta", actionIntent(context, WorkoutActionReceiver.ACTION_SKIP))
        .addAction(0, "-15s", actionIntent(context, WorkoutActionReceiver.ACTION_MINUS))
        .addAction(0, "+15s", actionIntent(context, WorkoutActionReceiver.ACTION_PLUS))
    } else {
      builder
        .setContentTitle(state.setTitle ?: "Allenamento in corso")
        .setContentText(state.setText ?: "Tutte le serie completate")
        .setStyle(NotificationCompat.BigTextStyle().bigText(state.setText ?: "Tutte le serie completate"))
      if (state.setTitle != null && state.canComplete) {
        builder.addAction(0, "Completa la serie", actionIntent(context, WorkoutActionReceiver.ACTION_COMPLETE))
      }
    }
    return builder.build()
  }

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(CHANNEL_ID, "Allenamento in corso", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Serie e recupero dell'allenamento, con i comandi rapidi"
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      enableVibration(false)
      setSound(null, null)
      lightColor = Color.YELLOW
    }
    manager.createNotificationChannel(channel)
  }

  private fun actionIntent(context: Context, action: String): PendingIntent {
    val intent = Intent(context, WorkoutActionReceiver::class.java)
      .setAction("${WorkoutActionReceiver.INTENT_ACTION}.$action")
      .putExtra(WorkoutActionReceiver.EXTRA_ACTION, action)
    return PendingIntent.getBroadcast(
      context,
      action.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  /** Brings the app back where it was (or starts it). */
  private fun openAppIntent(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
    return PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** The monochrome icon made by the expo-notifications config plugin. */
  private fun smallIcon(context: Context): Int {
    val id = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (id != 0) id else context.applicationInfo.icon
  }

  // -------------------------------------------------------------------------
  // Storage
  // -------------------------------------------------------------------------

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun save(context: Context, state: State?) {
    val edit = prefs(context).edit()
    if (state == null) edit.remove(KEY_STATE) else edit.putString(KEY_STATE, state.toJson())
    edit.apply()
  }

  private fun load(context: Context): State? =
    prefs(context).getString(KEY_STATE, null)?.let { State.fromJson(it) }
}
