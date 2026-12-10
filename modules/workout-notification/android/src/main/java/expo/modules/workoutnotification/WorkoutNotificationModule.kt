package expo.modules.workoutnotification

import android.content.Context
import androidx.core.os.bundleOf
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** What the workout notification shows; see WorkoutNotification.State. */
class StateRecord : Record {
  @Field val setTitle: String? = null
  @Field val setText: String? = null
  @Field val canComplete: Boolean = false
  @Field val restTitle: String? = null
  @Field val restText: String? = null
  @Field val restEndAt: Double = 0.0
  @Field val restDuration: Double = 0.0
}

/**
 * JS bridge for the ongoing workout notification. Taps on its buttons come
 * back as "onAction" events: complete, skip, minus, plus.
 */
class WorkoutNotificationModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context not available")

  override fun definition() = ModuleDefinition {
    Name("WorkoutNotification")

    Events("onAction")

    OnCreate {
      instance = this@WorkoutNotificationModule
      // JS loads this module while the app is on screen.
      if (appContext.currentActivity != null) WorkoutNotification.setAppVisible(context, true)
    }

    // The notification is shown only while the app is in the background.
    OnActivityEntersForeground {
      WorkoutNotification.setAppVisible(context, true)
    }

    OnActivityEntersBackground {
      WorkoutNotification.setAppVisible(context, false)
    }

    OnDestroy {
      if (instance === this@WorkoutNotificationModule) instance = null
    }

    Function("show") { state: StateRecord ->
      WorkoutNotification.show(
        context,
        WorkoutNotification.State(
          setTitle = state.setTitle,
          setText = state.setText,
          canComplete = state.canComplete,
          restTitle = state.restTitle,
          restText = state.restText,
          restEndAt = state.restEndAt.toLong(),
          restDuration = state.restDuration.toLong(),
        ),
      )
    }

    Function("hide") {
      WorkoutNotification.hide(context)
    }

    /** Button taps that arrived while JS was not running, oldest first. */
    Function("consumePendingActions") {
      WorkoutNotification.consumePendingActions(context)
    }
  }

  private fun emit(action: String) {
    sendEvent("onAction", bundleOf("action" to action))
  }

  companion object {
    @Volatile private var instance: WorkoutNotificationModule? = null

    /** Sends a button tap to JS; false when JS is not running. */
    fun dispatch(action: String): Boolean {
      val module = instance ?: return false
      return try {
        module.emit(action)
        true
      } catch (e: Exception) {
        false
      }
    }
  }
}
