package expo.modules.scansound

import android.media.AudioAttributes
import android.media.SoundPool
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Takes no audio focus, which would pause the audiobook, and is silent when the phone is. */
class ScanSoundModule : Module() {
  private lateinit var pool: SoundPool
  private lateinit var sounds: Map<String, Int>

  override fun definition() = ModuleDefinition {
    Name("ScanSound")

    OnCreate {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      pool = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(attributes).build()
      sounds = mapOf(
        "fits" to pool.load(context, R.raw.scan_fits, 1),
        "aside" to pool.load(context, R.raw.scan_aside, 1),
      )
    }

    Function("play") { name: String ->
      sounds[name]?.let { pool.play(it, 1f, 1f, 0, 0, 1f) }
      Unit
    }

    OnDestroy {
      pool.release()
    }
  }
}
