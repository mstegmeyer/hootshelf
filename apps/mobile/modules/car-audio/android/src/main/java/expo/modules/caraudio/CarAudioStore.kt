package expo.modules.caraudio

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.facebook.react.ReactApplication
import java.lang.ref.WeakReference
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

internal data class PendingPlayBook(
  val bookId: String,
  val fileId: String,
  val chapterStartMs: Long?,
)

/**
 * Process-wide state bridge between the MediaLibraryService (which Android Auto
 * can bind cold) and the Expo module attached to the React Native runtime.
 */
internal object CarAudioStore {
  interface Listener {
    fun onSnapshotChanged(snapshot: CarLibrarySnapshot?)
    fun onPlaybackChanged(playback: CarPlaybackState?)
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val listeners = CopyOnWriteArraySet<Listener>()

  @Volatile
  var snapshot: CarLibrarySnapshot? = null
    private set

  @Volatile
  var playback: CarPlaybackState? = null
    private set

  @Volatile
  var playbackCapturedAtRealtimeMs: Long = 0L
    private set

  private val moduleRef = AtomicReference<WeakReference<CarAudioModule>?>(null)
  private val pendingConnect = AtomicBoolean(false)
  private val pendingPlayBook = AtomicReference<PendingPlayBook?>(null)
  private val suppressAutoPlayUntilMs = AtomicLong(0L)
  private val lastPlayBookFileId = AtomicReference<String?>(null)

  fun addListener(listener: Listener) {
    listeners.add(listener)
  }

  fun removeListener(listener: Listener) {
    listeners.remove(listener)
  }

  fun attachModule(module: CarAudioModule) {
    moduleRef.set(WeakReference(module))
    if (pendingConnect.compareAndSet(true, false)) {
      module.emitConnected()
    }
    pendingPlayBook.getAndSet(null)?.let { pending ->
      module.emitPlayBook(pending.bookId, pending.fileId, pending.chapterStartMs)
    }
  }

  fun detachModule(module: CarAudioModule) {
    val current = moduleRef.get()?.get()
    if (current === module) {
      moduleRef.set(null)
    }
  }

  fun updateSnapshot(next: CarLibrarySnapshot) {
    snapshot = next
    for (listener in listeners) {
      listener.onSnapshotChanged(next)
    }
  }

  fun updatePlayback(next: CarPlaybackState?) {
    playback = next
    playbackCapturedAtRealtimeMs = SystemClock.elapsedRealtime()
    if (next != null && next.fileId == lastPlayBookFileId.get()) {
      suppressAutoPlayUntilMs.set(0L)
      lastPlayBookFileId.set(null)
    }
    for (listener in listeners) {
      listener.onPlaybackChanged(next)
    }
  }

  fun notifyConnected() {
    val module = moduleRef.get()?.get()
    if (module != null) {
      module.emitConnected()
    } else {
      pendingConnect.set(true)
    }
  }

  fun emitPlayBook(bookId: String, fileId: String, chapterStartMs: Long?) {
    lastPlayBookFileId.set(fileId)
    suppressAutoPlayUntilMs.set(SystemClock.elapsedRealtime() + AUTO_PLAY_SUPPRESS_WINDOW_MS)
    val module = moduleRef.get()?.get()
    if (module != null) {
      module.emitPlayBook(bookId, fileId, chapterStartMs)
    } else {
      pendingPlayBook.set(PendingPlayBook(bookId, fileId, chapterStartMs))
    }
  }

  fun shouldSuppressAutoPlay(): Boolean =
    SystemClock.elapsedRealtime() < suppressAutoPlayUntilMs.get()

  fun emitCommand(type: String, positionMs: Double? = null, rate: Double? = null) {
    val module = moduleRef.get()?.get() ?: return
    module.emitCommand(type, positionMs, rate)
  }

  fun ensureReactNativeStarted(context: Context) {
    val app = context.applicationContext as? ReactApplication ?: return
    val start = Runnable {
      try {
        app.reactHost?.start()
      } catch (_: Exception) {
        // ReactHost may already be starting or running.
      }
    }
    if (Looper.myLooper() == Looper.getMainLooper()) {
      start.run()
    } else {
      mainHandler.post(start)
    }
  }

  private const val AUTO_PLAY_SUPPRESS_WINDOW_MS = 500L
}
