package expo.modules.caraudio

import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.sharedobjects.SharedRef

class CarAudioModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var controllerFuture: ListenableFuture<MediaController>? = null

  private val appContextOrNull: Context?
    get() = appContext.reactContext?.applicationContext

  override fun definition() = ModuleDefinition {
    Name("CarAudio")

    Events("connected", "playBook", "command", "silentPause")

    OnCreate {
      CarAudioStore.attachModule(this@CarAudioModule)
    }

    OnDestroy {
      CarAudioStore.detachModule(this@CarAudioModule)
      releaseController()
    }

    Function("setLibrarySnapshot") { json: String ->
      CarAudioJson.parseSnapshot(json)?.let { snapshot ->
        CarAudioStore.updateSnapshot(snapshot)
      }
    }

    Function("setPlaybackState") { json: String? ->
      val state = CarAudioJson.parsePlayback(json)
      CarAudioStore.updatePlayback(state)
      if (state != null) {
        ensureServiceConnected()
      }
    }

    // Also ends while the app is not in front, when React Native runs no timers.
    AsyncFunction("wait") { ms: Double, promise: Promise ->
      mainHandler.postDelayed({ promise.resolve() }, ms.toLong())
    }

    // expo-audio reports a pause from outside, as by a headset, only while the player sounds.
    Function("reportSilentPauses") { player: SharedRef<Player> ->
      mainHandler.post {
        player.ref.addListener(object : Player.Listener {
          override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
            if (!playWhenReady && player.ref.playbackState != Player.STATE_READY) {
              sendEvent("silentPause", emptyMap<String, Any?>())
            }
          }
        })
      }
    }
  }

  internal fun emitConnected() {
    sendEvent("connected", emptyMap<String, Any?>())
  }

  internal fun emitPlayBook(bookId: String, fileId: String, chapterStartMs: Long?) {
    val payload = buildMap<String, Any?> {
      put("bookId", bookId)
      put("fileId", fileId)
      if (chapterStartMs != null) {
        put("chapterStartMs", chapterStartMs.toDouble())
      }
    }
    sendEvent("playBook", payload)
  }

  internal fun emitCommand(type: String, positionMs: Double? = null, rate: Double? = null) {
    val payload = buildMap<String, Any?> {
      put("type", type)
      if (positionMs != null) {
        put("positionMs", positionMs)
      }
      if (rate != null) {
        put("rate", rate)
      }
    }
    sendEvent("command", payload)
  }

  private fun ensureServiceConnected() {
    val ctx = appContextOrNull ?: return
    val connect = Runnable {
      val existing = controllerFuture
      if (existing != null) return@Runnable
      try {
        val token = SessionToken(ctx, ComponentName(ctx, CarAudioService::class.java))
        controllerFuture = MediaController.Builder(ctx, token).buildAsync()
      } catch (_: Exception) {
        controllerFuture = null
      }
    }
    if (Looper.myLooper() == Looper.getMainLooper()) {
      connect.run()
    } else {
      mainHandler.post(connect)
    }
  }

  private fun releaseController() {
    val release = Runnable {
      controllerFuture?.let { MediaController.releaseFuture(it) }
      controllerFuture = null
    }
    if (Looper.myLooper() == Looper.getMainLooper()) {
      release.run()
    } else {
      mainHandler.post(release)
    }
  }
}
