package expo.modules.workoutnotification

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.widget.RemoteViews
import androidx.annotation.RequiresApi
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
 * It is shown only while the app is in the background: with the app open the
 * screen already shows the same things, so the notification, its status bar
 * icon and the foreground service go away (see setAppVisible).
 *
 * On Android 16+ the rest state is a Live Update (a promoted ongoing
 * notification): the status bar shows a chip with the countdown in place of
 * the app icon, and tapping the chip opens the notification. Older versions
 * keep the custom layout with the progress bar.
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
  /** Quiete gym-blue accent (#78c2f5), the app's theme color (src/lib/theme.ts). */
  private const val ACCENT = 0xFF78C2F5.toInt()
  /** Notification.EXTRA_REQUEST_PROMOTED_ONGOING: public only from SDK 37, read by Android 16 too. */
  private const val EXTRA_REQUEST_PROMOTED_ONGOING = "android.requestPromotedOngoing"
  private const val LIVE_UPDATES_SDK = 36

  /** True while an activity of the app is on screen: then nothing is posted. */
  @Volatile private var appVisible = false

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
    if (!appVisible) startService(context)
    render(context)
  }

  /**
   * Called when the app comes to the screen or leaves it. Leaving runs in the
   * activity's onPause, while the app still counts as in the foreground, so
   * starting the foreground service is allowed there.
   */
  fun setAppVisible(context: Context, visible: Boolean) {
    appVisible = visible
    if (visible) {
      handler.removeCallbacks(tick)
      stopService(context)
      NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    } else {
      val workout = load(context) != null
      if (workout) {
        startService(context)
        render(context)
      }
      LauncherIcon.apply(context, workout)
    }
  }

  /** Whether the notification should be on screen now: a workout is saved and the app is away. */
  fun shouldShow(context: Context): Boolean = !appVisible && load(context) != null

  private fun startService(context: Context) {
    if (!WorkoutService.running && !WorkoutService.starting) {
      try {
        WorkoutService.starting = true
        ContextCompat.startForegroundService(context, Intent(context, WorkoutService::class.java))
      } catch (e: Exception) {
        // Starting a foreground service from the background is not allowed:
        // a plain notification still works.
        WorkoutService.starting = false
      }
    }
  }

  /**
   * Stops the service. A service started with startForegroundService must call
   * startForeground before it stops, or Android kills the app: when the app goes
   * away and comes back at once (a deep link, a quick switch), the stop would land
   * before the service has started. Then it is left to start: it checks
   * shouldShow and stops itself.
   */
  private fun stopService(context: Context) {
    if (WorkoutService.starting) return
    context.stopService(Intent(context, WorkoutService::class.java))
  }

  /** A bare notification, for a service that must start in the foreground but has nothing to show. */
  fun placeholder(context: Context): Notification {
    ensureChannel(context)
    return NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setColor(ACCENT)
      .setSilent(true)
      .setContentTitle("Allenamento in corso")
      .build()
  }

  fun hide(context: Context) {
    save(context, null)
    handler.removeCallbacks(tick)
    stopService(context)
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
    if (state == null || notification == null || appVisible) {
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
    if (state.resting(now) && Build.VERSION.SDK_INT >= LIVE_UPDATES_SDK) return buildLiveRest(context, state, now)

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

  /**
   * The rest state as a Live Update. A promoted notification must use a
   * standard template (no custom views), be ongoing, have a title and not be
   * colorized; the chip in the status bar shows the countdown chronometer.
   */
  @RequiresApi(LIVE_UPDATES_SDK)
  private fun buildLiveRest(context: Context, state: State, now: Long): Notification {
    val total = maxOf(1L, state.restDuration * 1000)
    val elapsed = ((total - (state.restEndAt - now)) * 1000 / total).toInt().coerceIn(0, 1000)
    fun action(title: String, action: String) =
      Notification.Action.Builder(null, title, actionIntent(context, action)).build()
    val builder = Notification.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setColor(ACCENT)
      .setContentTitle(state.restTitle ?: "Recupero")
      .setContentText(state.restText ?: "")
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setCategory(Notification.CATEGORY_STATUS)
      .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
      // The countdown, in the notification and in the status bar chip.
      .setWhen(state.restEndAt)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)
      .setStyle(
        // Styled by progress (the default): the part of the rest still to go is drawn faded.
        Notification.ProgressStyle()
          .setProgressSegments(listOf(Notification.ProgressStyle.Segment(1000).setColor(ACCENT)))
          .setProgress(elapsed),
      )
      .addAction(action("Salta", WorkoutActionReceiver.ACTION_SKIP))
      .addAction(action("-15s", WorkoutActionReceiver.ACTION_MINUS))
      .addAction(action("+15s", WorkoutActionReceiver.ACTION_PLUS))
      // Samsung One UI shows promoted notifications in its status bar chip only for allowlisted
      // apps, or for every app with Developer options > "Notifiche live per tutte le app" on.
      // The undocumented "android.ongoingActivityNoti.automation" extra also opens it, but One UI
      // then labels the notification "Gemini Intelligence", so it is not used.
      .addExtras(Bundle().apply { putBoolean(EXTRA_REQUEST_PROMOTED_ONGOING, true) })
    openAppIntent(context)?.let { builder.setContentIntent(it) }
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
      lightColor = ACCENT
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
