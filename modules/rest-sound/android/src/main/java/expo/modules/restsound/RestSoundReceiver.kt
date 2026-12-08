package expo.modules.restsound

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper

/**
 * Plays res/raw/rest_done on the media stream: it follows the media (music)
 * volume, so it is heard even with notifications or the ringer on silent.
 * Music playing at the same time is ducked for the length of the sound.
 */
class RestSoundReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val pending = goAsync()
    val audio = context.getSystemService(AudioManager::class.java)
    val attributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_MEDIA)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
      .setAudioAttributes(attributes)
      .build()

    val player = MediaPlayer.create(context, R.raw.rest_done, attributes, audio?.generateAudioSessionId() ?: 0)
    if (player == null) {
      pending.finish()
      return
    }

    var done = false
    val finish = {
      if (!done) {
        done = true
        player.release()
        audio?.abandonAudioFocusRequest(focus)
        pending.finish()
      }
    }
    player.setOnCompletionListener { finish() }
    player.setOnErrorListener { _, _, _ -> finish(); true }
    // Safety net: a broadcast must finish within 10 s.
    Handler(Looper.getMainLooper()).postDelayed({ finish() }, 5000)

    audio?.requestAudioFocus(focus)
    player.start()
  }
}
