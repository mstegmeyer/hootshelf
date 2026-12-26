package expo.modules.caraudio

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.SimpleBasePlayer
import androidx.media3.common.util.UnstableApi
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

/**
 * Projection of the JS-owned playback state onto a Media3 Player so Android Auto
 * and the system media controls stay synchronized with expo-audio playback.
 */
@OptIn(UnstableApi::class)
internal class CarPlaybackPlayer(
  private val context: Context,
) : SimpleBasePlayer(Looper.getMainLooper()) {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var currentState: CarPlaybackState? = CarAudioStore.playback
  private var capturedAtRealtimeMs: Long = CarAudioStore.playbackCapturedAtRealtimeMs

  fun updateState(next: CarPlaybackState?) {
    val capturedAt = CarAudioStore.playbackCapturedAtRealtimeMs
    val apply = Runnable {
      currentState = next
      capturedAtRealtimeMs = capturedAt
      invalidateState()
    }
    if (Looper.myLooper() == Looper.getMainLooper()) {
      apply.run()
    } else {
      mainHandler.post(apply)
    }
  }

  override fun getState(): State {
    val state = currentState
    if (state == null) {
      return State.Builder()
        .setAvailableCommands(IDLE_COMMANDS)
        .setPlaybackState(STATE_IDLE)
        .setPlayWhenReady(false, PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
        .setPlaylist(emptyList())
        .setCurrentMediaItemIndex(C.INDEX_UNSET)
        .setSeekBackIncrementMs(SEEK_BACK_MS)
        .setSeekForwardIncrementMs(SEEK_FORWARD_MS)
        .build()
    }

    val artworkUri = CarArtworkProvider.uriFor(context, state.coverPath)
    val playlist = mutableListOf<MediaItemData>()
    val currentIndex: Int
    val baseElapsedMs: Long
    val itemDurationMs: Long

    if (state.chapters.isNotEmpty()) {
      for (chapter in state.chapters) {
        val metadata = MediaMetadata.Builder()
          .setTitle(chapter.title.ifEmpty { state.chapterTitle.ifEmpty { state.bookTitle } })
          .setAlbumTitle(state.bookTitle)
          .setArtist(state.authors)
          .setArtworkUri(artworkUri)
          .setMediaType(MediaMetadata.MEDIA_TYPE_AUDIO_BOOK_CHAPTER)
          .setIsBrowsable(false)
          .setIsPlayable(true)
          .build()
        val mediaItem = MediaItem.Builder()
          .setMediaId("${CarAudioService.CHAPTER_PREFIX}${state.fileId}:${chapter.index}")
          .setMediaMetadata(metadata)
          .build()
        // Now Playing says what the app decided; the queue keeps the chapter's name.
        val shown = if (chapter.index == state.chapterIndex) {
          metadata.buildUpon().setTitle(state.chapterTitle).build()
        } else {
          metadata
        }
        playlist.add(
          MediaItemData.Builder("${state.fileId}:${chapter.index}")
            .setMediaItem(mediaItem)
            .setMediaMetadata(shown)
            .setDurationUs(chapter.durationMs.toDurationUs())
            .setIsSeekable(true)
            .setIsDynamic(false)
            .build(),
        )
      }
      currentIndex = state.chapterIndex.coerceIn(0, state.chapters.lastIndex)
      baseElapsedMs = state.chapterElapsedMs
      itemDurationMs = state.chapterDurationMs.takeIf { it > 0L }
        ?: state.chapters[currentIndex].durationMs
    } else {
      val metadata = MediaMetadata.Builder()
        .setTitle(state.chapterTitle)
        .setAlbumTitle(state.bookTitle)
        .setArtist(state.authors)
        .setArtworkUri(artworkUri)
        .setMediaType(MediaMetadata.MEDIA_TYPE_AUDIO_BOOK)
        .setIsBrowsable(false)
        .setIsPlayable(true)
        .build()
      val mediaItem = MediaItem.Builder()
        .setMediaId("${CarAudioService.BOOK_PREFIX}${state.fileId}")
        .setMediaMetadata(metadata)
        .build()
      playlist.add(
        MediaItemData.Builder(state.fileId)
          .setMediaItem(mediaItem)
          .setMediaMetadata(metadata)
          .setDurationUs(state.durationMs.toDurationUs())
          .setIsSeekable(true)
          .setIsDynamic(false)
          .build(),
      )
      currentIndex = 0
      baseElapsedMs = state.positionMs
      itemDurationMs = state.durationMs
    }

    val rate = state.rate.toFloat().coerceIn(0.25f, 4.0f)
    val timePasses = state.playing && !state.waiting
    val elapsedMs = if (timePasses && capturedAtRealtimeMs > 0L) {
      val delta = ((SystemClock.elapsedRealtime() - capturedAtRealtimeMs).coerceAtLeast(0L) * rate).toLong()
      val raw = baseElapsedMs + delta
      if (itemDurationMs > 0L) raw.coerceIn(0L, itemDurationMs) else raw.coerceAtLeast(0L)
    } else {
      baseElapsedMs.coerceAtLeast(0L)
    }

    val positionSupplier = if (timePasses) {
      PositionSupplier.getExtrapolating(elapsedMs, rate)
    } else {
      PositionSupplier.getConstant(elapsedMs)
    }

    val commands = Player.Commands.Builder().apply {
      add(COMMAND_PLAY_PAUSE)
      add(COMMAND_PREPARE)
      add(COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
      add(COMMAND_SEEK_BACK)
      add(COMMAND_SEEK_FORWARD)
      add(COMMAND_GET_CURRENT_MEDIA_ITEM)
      add(COMMAND_GET_TIMELINE)
      add(COMMAND_GET_METADATA)
      add(COMMAND_SET_SPEED_AND_PITCH)
      add(COMMAND_SET_MEDIA_ITEM)
      if (state.chapters.size > 1) {
        add(COMMAND_SEEK_TO_PREVIOUS)
        add(COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
        add(COMMAND_SEEK_TO_NEXT)
        add(COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
        add(COMMAND_SEEK_TO_MEDIA_ITEM)
      }
    }.build()

    return State.Builder()
      .setAvailableCommands(commands)
      .setPlaybackState(STATE_READY)
      // While it waits, the time stands still but Pause has to stay: as "buffering",
      // Android's media controls show a spinner in its place that takes no taps, and
      // every other reason than "scrubbing" shows Play (Util.shouldShowPlayButton).
      .setPlaybackSuppressionReason(
        if (state.playing && state.waiting) {
          PLAYBACK_SUPPRESSION_REASON_SCRUBBING
        } else {
          PLAYBACK_SUPPRESSION_REASON_NONE
        },
      )
      .setPlayWhenReady(state.playing, PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST)
      .setPlaybackParameters(PlaybackParameters(rate))
      .setPlaylist(playlist)
      .setCurrentMediaItemIndex(currentIndex)
      .setContentPositionMs(positionSupplier)
      .setSeekBackIncrementMs(SEEK_BACK_MS)
      .setSeekForwardIncrementMs(SEEK_FORWARD_MS)
      .build()
  }

  override fun handleSetPlayWhenReady(playWhenReady: Boolean): ListenableFuture<*> {
    if (playWhenReady) {
      if (!CarAudioStore.shouldSuppressAutoPlay()) {
        CarAudioStore.emitCommand("play")
      }
    } else {
      CarAudioStore.emitCommand("pause")
    }
    return Futures.immediateVoidFuture()
  }

  override fun handleSetMediaItems(
    mediaItems: List<MediaItem>,
    startIndex: Int,
    startPositionMs: Long,
  ): ListenableFuture<*> = Futures.immediateVoidFuture()

  override fun handleSeek(
    mediaItemIndex: Int,
    positionMs: Long,
    seekCommand: Int,
  ): ListenableFuture<*> {
    val state = currentState
    when (seekCommand) {
      COMMAND_SEEK_TO_NEXT, COMMAND_SEEK_TO_NEXT_MEDIA_ITEM -> {
        CarAudioStore.emitCommand("nextChapter")
      }
      COMMAND_SEEK_TO_PREVIOUS, COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM -> {
        CarAudioStore.emitCommand("previousChapter")
      }
      COMMAND_SEEK_FORWARD -> {
        CarAudioStore.emitCommand("skipForward")
      }
      COMMAND_SEEK_BACK -> {
        CarAudioStore.emitCommand("skipBackward")
      }
      else -> {
        if (
          state != null &&
          mediaItemIndex != C.INDEX_UNSET &&
          mediaItemIndex != state.chapterIndex &&
          mediaItemIndex in state.chapters.indices
        ) {
          CarAudioStore.emitPlayBook(
            state.bookId,
            state.fileId,
            state.chapters[mediaItemIndex].startMs,
          )
        } else if (positionMs != C.TIME_UNSET) {
          CarAudioStore.emitCommand("seek", positionMs = positionMs.coerceAtLeast(0L).toDouble())
        }
      }
    }
    return Futures.immediateVoidFuture()
  }

  override fun handleSetPlaybackParameters(
    playbackParameters: PlaybackParameters,
  ): ListenableFuture<*> {
    CarAudioStore.emitCommand("setRate", rate = playbackParameters.speed.toDouble())
    return Futures.immediateVoidFuture()
  }

  private fun Long.toDurationUs(): Long =
    if (this > 0L) this * 1000L else C.TIME_UNSET

  companion object {
    const val SEEK_BACK_MS = 15_000L
    const val SEEK_FORWARD_MS = 30_000L

    private val IDLE_COMMANDS = Player.Commands.Builder()
      .add(COMMAND_PLAY_PAUSE)
      .add(COMMAND_PREPARE)
      .add(COMMAND_GET_CURRENT_MEDIA_ITEM)
      .add(COMMAND_GET_TIMELINE)
      .add(COMMAND_GET_METADATA)
      .add(COMMAND_SET_MEDIA_ITEM)
      .build()
  }
}
