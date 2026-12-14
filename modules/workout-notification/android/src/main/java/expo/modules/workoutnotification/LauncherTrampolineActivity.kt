package expo.modules.workoutnotification

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * What the launcher icons open (the <activity-alias> of plugins/with-launcher-icons.js
 * point here, not at MainActivity). It starts MainActivity with an explicit
 * intent and closes at once, so the app's task is rooted at MainActivity and
 * not at an icon alias: when LauncherIcon disables an alias, Android removes
 * the tasks started from it, which would close the app.
 */
class LauncherTrampolineActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // The alias is "<namespace>.LauncherIdle"; MainActivity sits in the same namespace.
    val alias = intent?.component?.className
    if (alias != null && alias.contains('.')) {
      val main = Intent(Intent.ACTION_MAIN)
        .addCategory(Intent.CATEGORY_LAUNCHER)
        .setClassName(packageName, alias.substringBeforeLast('.') + ".MainActivity")
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      intent?.sourceBounds?.let { main.sourceBounds = it }
      try {
        startActivity(main)
      } catch (e: Exception) {
        // Nothing else to open: the icon just does nothing.
      }
    }
    finish()
    @Suppress("DEPRECATION")
    overridePendingTransition(0, 0)
  }
}
