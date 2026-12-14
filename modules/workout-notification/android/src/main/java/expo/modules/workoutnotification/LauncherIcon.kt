package expo.modules.workoutnotification

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.util.Log

/**
 * Swaps the launcher icon: one at rest, one while a workout is in progress.
 * The icons are two <activity-alias> of MainActivity (plugins/with-launcher-icons.js),
 * and exactly one is enabled. Called when the app leaves the screen: changing
 * them while the app is on screen can close it on some launchers.
 */
object LauncherIcon {
  private const val TAG = "LauncherIcon"
  private const val IDLE = ".LauncherIdle"
  private const val WORKOUT = ".LauncherWorkout"

  fun apply(context: Context, workout: Boolean) {
    try {
      val pm = context.packageManager
      @Suppress("DEPRECATION")
      val activities = pm.getPackageInfo(
        context.packageName,
        PackageManager.GET_ACTIVITIES or PackageManager.MATCH_DISABLED_COMPONENTS,
      ).activities ?: return
      // Class names come from the namespace, which in the dev build differs from the package name.
      val idle = activities.firstOrNull { it.name.endsWith(IDLE) } ?: return
      val active = activities.firstOrNull { it.name.endsWith(WORKOUT) } ?: return
      val (on, off) = if (workout) active to idle else idle to active
      // Enable first, so the app is never left without a launcher icon.
      set(pm, ComponentName(context.packageName, on.name), on.enabled, true)
      set(pm, ComponentName(context.packageName, off.name), off.enabled, false)
    } catch (e: Exception) {
      Log.w(TAG, "Could not switch the launcher icon", e)
    }
  }

  private fun set(pm: PackageManager, component: ComponentName, manifestEnabled: Boolean, enabled: Boolean) {
    val current = when (pm.getComponentEnabledSetting(component)) {
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
      PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> manifestEnabled
      else -> false
    }
    if (current == enabled) return
    pm.setComponentEnabledSetting(
      component,
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
  }
}
