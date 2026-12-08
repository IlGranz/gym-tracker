package expo.modules.workoutnotification

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Handles the notification buttons. */
class WorkoutActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.getStringExtra(EXTRA_ACTION) ?: return
    // Rest buttons answer at once; JS then sends the authoritative state.
    when (action) {
      ACTION_SKIP -> WorkoutNotification.skipRest(context)
      ACTION_MINUS -> WorkoutNotification.adjustRest(context, -15_000L)
      ACTION_PLUS -> WorkoutNotification.adjustRest(context, 15_000L)
    }
    if (!WorkoutNotificationModule.dispatch(action)) {
      WorkoutNotification.queuePendingAction(context, action)
    }
  }

  companion object {
    const val INTENT_ACTION = "expo.modules.workoutnotification.ACTION"
    const val EXTRA_ACTION = "action"
    const val ACTION_COMPLETE = "complete"
    const val ACTION_SKIP = "skip"
    const val ACTION_MINUS = "minus"
    const val ACTION_PLUS = "plus"
  }
}
