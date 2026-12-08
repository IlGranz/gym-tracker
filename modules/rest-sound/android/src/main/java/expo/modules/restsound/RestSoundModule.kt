package expo.modules.restsound

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS bridge: schedule or cancel the "rest finished" sound. */
class RestSoundModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context not available")

  override fun definition() = ModuleDefinition {
    Name("RestSound")

    Function("schedule") { atMillis: Double ->
      RestSound.schedule(context, atMillis.toLong())
    }

    Function("cancel") {
      RestSound.cancel(context)
    }
  }
}
