package expo.modules.caraudio

import android.app.PendingIntent
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaConstants
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionError
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.CopyOnWriteArraySet
import kotlin.math.abs

@OptIn(UnstableApi::class)
class CarAudioService : MediaLibraryService() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val subscribedParents = CopyOnWriteArraySet<String>()
  private var player: CarPlaybackPlayer? = null
  private var session: MediaLibrarySession? = null

  private val storeListener = object : CarAudioStore.Listener {
    override fun onSnapshotChanged(snapshot: CarLibrarySnapshot?) {
      runOnMain {
        notifyLibraryChanged(snapshot)
        updateCustomButtons(CarAudioStore.playback)
      }
    }

    override fun onPlaybackChanged(playback: CarPlaybackState?) {
      runOnMain {
        player?.updateState(playback)
        updateCustomButtons(playback)
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    val carPlayer = CarPlaybackPlayer(this)
    player = carPlayer

    val builder = MediaLibrarySession.Builder(this, carPlayer, LibraryCallback())
      .setId(SESSION_ID)
    buildSessionActivity()?.let { builder.setSessionActivity(it) }
    val createdSession = builder.build()
    session = createdSession

    updateCustomButtons(CarAudioStore.playback)
    CarAudioStore.addListener(storeListener)
    CarAudioStore.ensureReactNativeStarted(this)
    CarAudioStore.notifyConnected()
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? =
    session

  override fun onTaskRemoved(rootIntent: Intent?) {
    if (player?.playWhenReady != true) {
      stopSelf()
    }
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    CarAudioStore.removeListener(storeListener)
    mainHandler.removeCallbacksAndMessages(null)
    session?.release()
    session = null
    player?.release()
    player = null
    subscribedParents.clear()
    super.onDestroy()
  }

  private fun runOnMain(action: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) {
      action()
    } else {
      mainHandler.post(action)
    }
  }

  private fun buildSessionActivity(): PendingIntent? {
    val intent = packageManager.getLaunchIntentForPackage(packageName) ?: return null
    return PendingIntent.getActivity(
      this,
      0,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun notifyLibraryChanged(snapshot: CarLibrarySnapshot?) {
    val librarySession = session ?: return
    val rootItems = childrenFor(ROOT_ID, snapshot)
    librarySession.notifyChildrenChanged(ROOT_ID, rootItems.size, null)

    val continueCount = childrenFor(TAB_CONTINUE, snapshot).size
    librarySession.notifyChildrenChanged(TAB_CONTINUE, continueCount, null)

    val listeningCount = childrenFor(TAB_LISTENING, snapshot).size
    librarySession.notifyChildrenChanged(TAB_LISTENING, listeningCount, null)

    val downloadedCount = childrenFor(TAB_DOWNLOADED, snapshot).size
    librarySession.notifyChildrenChanged(TAB_DOWNLOADED, downloadedCount, null)

    val chapterParents = mutableSetOf<String>()
    snapshot?.continueItem?.let { chapterParents.add("$CHAPTERS_PREFIX${it.fileId}") }
    CarAudioStore.playback?.let { chapterParents.add("$CHAPTERS_PREFIX${it.fileId}") }
    for (parentId in subscribedParents) {
      if (parentId.startsWith(CHAPTERS_PREFIX)) {
        chapterParents.add(parentId)
      }
    }
    for (parentId in chapterParents) {
      librarySession.notifyChildrenChanged(parentId, childrenFor(parentId, snapshot).size, null)
    }
  }

  private fun updateCustomButtons(playback: CarPlaybackState?) {
    val librarySession = session ?: return
    val strings = CarAudioStore.snapshot?.strings
    val rate = playback?.rate ?: 1.0
    val speedLabel = "${formatCarSpeed(rate)}x"
    val hasChapters = (playback?.chapterCount ?: 0) > 1

    val backSlots = if (hasChapters) {
      intArrayOf(CommandButton.SLOT_BACK_SECONDARY, CommandButton.SLOT_OVERFLOW)
    } else {
      intArrayOf(CommandButton.SLOT_BACK)
    }
    val forwardSlots = if (hasChapters) {
      intArrayOf(CommandButton.SLOT_FORWARD_SECONDARY, CommandButton.SLOT_OVERFLOW)
    } else {
      intArrayOf(CommandButton.SLOT_FORWARD)
    }

    val buttons = listOf(
      skipBackButton(playback?.skipBack)
        .setDisplayName(strings?.skipBack.orEmpty())
        .setEnabled(true)
        .setSessionCommand(SessionCommand(ACTION_SKIP_BACK, Bundle.EMPTY))
        .setSlots(*backSlots)
        .build(),
      skipForwardButton(playback?.skipForward)
        .setDisplayName(strings?.skipForward.orEmpty())
        .setEnabled(true)
        .setSessionCommand(SessionCommand(ACTION_SKIP_FORWARD, Bundle.EMPTY))
        .setSlots(*forwardSlots)
        .build(),
      CommandButton.Builder(speedIconFor(rate))
        .setDisplayName(
          strings?.speed?.takeIf { it.isNotEmpty() }?.let { "$it $speedLabel" } ?: speedLabel,
        )
        .setEnabled(true)
        .setSessionCommand(SessionCommand(ACTION_CYCLE_SPEED, Bundle.EMPTY))
        .setSlots(CommandButton.SLOT_OVERFLOW)
        .build(),
    )

    librarySession.setCustomLayout(buttons)
    librarySession.setMediaButtonPreferences(buttons)
  }

  /** Media3 has no icon for 45 and 60 seconds; the plain arrow is what a system falls back to. */
  private fun skipBackButton(seconds: Int?): CommandButton.Builder = when (seconds) {
    10 -> CommandButton.Builder(CommandButton.ICON_SKIP_BACK_10)
    15 -> CommandButton.Builder(CommandButton.ICON_SKIP_BACK_15)
    30 -> CommandButton.Builder(CommandButton.ICON_SKIP_BACK_30)
    45 -> CommandButton.Builder(CommandButton.ICON_SKIP_BACK)
      .setCustomIconResId(R.drawable.car_skip_back_45)
    60 -> CommandButton.Builder(CommandButton.ICON_SKIP_BACK)
      .setCustomIconResId(R.drawable.car_skip_back_60)
    else -> CommandButton.Builder(CommandButton.ICON_SKIP_BACK)
  }

  private fun skipForwardButton(seconds: Int?): CommandButton.Builder = when (seconds) {
    10 -> CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD_10)
    15 -> CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD_15)
    30 -> CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD_30)
    45 -> CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD)
      .setCustomIconResId(R.drawable.car_skip_forward_45)
    60 -> CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD)
      .setCustomIconResId(R.drawable.car_skip_forward_60)
    else -> CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD)
  }

  private fun speedIconFor(rate: Double): Int = when {
    abs(rate - 0.5) < 0.05 -> CommandButton.ICON_PLAYBACK_SPEED_0_5
    abs(rate - 0.8) < 0.05 -> CommandButton.ICON_PLAYBACK_SPEED_0_8
    abs(rate - 1.0) < 0.05 -> CommandButton.ICON_PLAYBACK_SPEED_1_0
    abs(rate - 1.2) < 0.05 -> CommandButton.ICON_PLAYBACK_SPEED_1_2
    abs(rate - 1.5) < 0.05 -> CommandButton.ICON_PLAYBACK_SPEED_1_5
    abs(rate - 1.8) < 0.05 -> CommandButton.ICON_PLAYBACK_SPEED_1_8
    abs(rate - 2.0) < 0.05 -> CommandButton.ICON_PLAYBACK_SPEED_2_0
    else -> CommandButton.ICON_PLAYBACK_SPEED
  }

  private fun rootItem(snapshot: CarLibrarySnapshot?): MediaItem {
    val extras = Bundle().apply {
      putInt(
        MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE,
        MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM,
      )
      putInt(
        MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE,
        MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM,
      )
    }
    val metadata = MediaMetadata.Builder()
      .setTitle(snapshot?.strings?.appName?.ifEmpty { null } ?: "Hootshelf")
      .setIsBrowsable(true)
      .setIsPlayable(false)
      .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_AUDIO_BOOKS)
      .setExtras(extras)
      .build()
    return MediaItem.Builder()
      .setMediaId(ROOT_ID)
      .setMediaMetadata(metadata)
      .build()
  }

  private fun folderItem(mediaId: String, title: String): MediaItem {
    val metadata = MediaMetadata.Builder()
      .setTitle(title)
      .setIsBrowsable(true)
      .setIsPlayable(false)
      .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_AUDIO_BOOKS)
      .build()
    return MediaItem.Builder()
      .setMediaId(mediaId)
      .setMediaMetadata(metadata)
      .build()
  }

  private fun infoItem(title: String): MediaItem {
    val metadata = MediaMetadata.Builder()
      .setTitle(title)
      .setIsBrowsable(false)
      .setIsPlayable(false)
      .build()
    return MediaItem.Builder()
      .setMediaId(EMPTY_MESSAGE_ID)
      .setMediaMetadata(metadata)
      .build()
  }

  private fun playableBookItem(book: CarBook): MediaItem {
    val extras = Bundle().apply {
      when {
        book.progress >= 0.99 -> {
          putInt(
            MediaConstants.EXTRAS_KEY_COMPLETION_STATUS,
            MediaConstants.EXTRAS_VALUE_COMPLETION_STATUS_FULLY_PLAYED,
          )
        }
        book.progress > 0.0 -> {
          putInt(
            MediaConstants.EXTRAS_KEY_COMPLETION_STATUS,
            MediaConstants.EXTRAS_VALUE_COMPLETION_STATUS_PARTIALLY_PLAYED,
          )
          putDouble(MediaConstants.EXTRAS_KEY_COMPLETION_PERCENTAGE, book.progress)
        }
        else -> {
          putInt(
            MediaConstants.EXTRAS_KEY_COMPLETION_STATUS,
            MediaConstants.EXTRAS_VALUE_COMPLETION_STATUS_NOT_PLAYED,
          )
        }
      }
    }
    val subtitle = book.subtitle.ifEmpty { book.authors }
    val metadata = MediaMetadata.Builder()
      .setTitle(book.title)
      .setArtist(book.authors)
      .setSubtitle(subtitle)
      .setArtworkUri(CarArtworkProvider.uriFor(this, book.coverPath))
      .setMediaType(MediaMetadata.MEDIA_TYPE_AUDIO_BOOK)
      .setIsBrowsable(false)
      .setIsPlayable(true)
      .setExtras(extras)
      .build()
    return MediaItem.Builder()
      .setMediaId("$BOOK_PREFIX${book.fileId}")
      .setMediaMetadata(metadata)
      .build()
  }

  private fun playableChapterItem(book: CarBook, chapter: CarChapter, strings: CarLibraryStrings?): MediaItem {
    val title = chapter.title.ifEmpty {
      strings?.chapterFallback?.ifEmpty { null }?.replace("{{number}}", (chapter.index + 1).toString())
        ?: "Chapter ${chapter.index + 1}"
    }
    val metadata = MediaMetadata.Builder()
      .setTitle(title)
      .setSubtitle(chapter.startLabel)
      .setAlbumTitle(book.title)
      .setArtist(book.authors)
      .setArtworkUri(CarArtworkProvider.uriFor(this, book.coverPath))
      .setMediaType(MediaMetadata.MEDIA_TYPE_AUDIO_BOOK_CHAPTER)
      .setIsBrowsable(false)
      .setIsPlayable(true)
      .build()
    return MediaItem.Builder()
      .setMediaId("$CHAPTER_PREFIX${book.fileId}:${chapter.index}")
      .setMediaMetadata(metadata)
      .build()
  }

  private fun childrenFor(parentId: String, snapshot: CarLibrarySnapshot?): List<MediaItem> {
    val strings = snapshot?.strings
    return when {
      parentId == ROOT_ID -> {
        if (snapshot == null || !snapshot.signedIn) {
          listOf(infoItem(strings?.emptySignedOut?.ifEmpty { null } ?: "Sign in on your phone"))
        } else if (
          snapshot.continueItem == null &&
          snapshot.listening.isEmpty() &&
          snapshot.downloaded.isEmpty()
        ) {
          listOf(infoItem(strings?.emptyNoDownloads?.ifEmpty { null } ?: "No audiobooks yet"))
        } else {
          listOf(
            folderItem(TAB_CONTINUE, strings?.continueSection?.ifEmpty { null } ?: "Continue"),
            folderItem(TAB_LISTENING, strings?.listeningSection?.ifEmpty { null } ?: "Listening"),
            folderItem(TAB_DOWNLOADED, strings?.downloadedSection?.ifEmpty { null } ?: "Downloaded"),
          )
        }
      }
      parentId == TAB_CONTINUE -> {
        val book = snapshot?.continueItem ?: return emptyList()
        buildList {
          add(playableBookItem(book))
          if (book.chapters.isNotEmpty()) {
            add(
              folderItem(
                "$CHAPTERS_PREFIX${book.fileId}",
                strings?.chapters?.ifEmpty { null } ?: "Chapters",
              ),
            )
          }
        }
      }
      parentId == TAB_LISTENING -> {
        snapshot?.listening?.map(::playableBookItem) ?: emptyList()
      }
      parentId == TAB_DOWNLOADED -> {
        snapshot?.downloaded?.map(::playableBookItem) ?: emptyList()
      }
      parentId.startsWith(CHAPTERS_PREFIX) -> {
        val fileId = parentId.removePrefix(CHAPTERS_PREFIX)
        val book = snapshot?.findBook(fileId) ?: return emptyList()
        book.chapters.map { playableChapterItem(book, it, strings) }
      }
      else -> emptyList()
    }
  }

  private fun resolveItem(mediaId: String, snapshot: CarLibrarySnapshot?): MediaItem? {
    val strings = snapshot?.strings
    return when {
      mediaId == ROOT_ID -> rootItem(snapshot)
      mediaId == TAB_CONTINUE -> folderItem(TAB_CONTINUE, strings?.continueSection?.ifEmpty { null } ?: "Continue")
      mediaId == TAB_LISTENING -> folderItem(TAB_LISTENING, strings?.listeningSection?.ifEmpty { null } ?: "Listening")
      mediaId == TAB_DOWNLOADED -> folderItem(TAB_DOWNLOADED, strings?.downloadedSection?.ifEmpty { null } ?: "Downloaded")
      mediaId.startsWith(CHAPTERS_PREFIX) -> {
        val fileId = mediaId.removePrefix(CHAPTERS_PREFIX)
        snapshot?.findBook(fileId) ?: return null
        folderItem(mediaId, strings?.chapters?.ifEmpty { null } ?: "Chapters")
      }
      mediaId.startsWith(BOOK_PREFIX) -> {
        val fileId = mediaId.removePrefix(BOOK_PREFIX)
        snapshot?.findBook(fileId)?.let(::playableBookItem)
      }
      mediaId.startsWith(CHAPTER_PREFIX) -> {
        val parsed = parseChapterMediaId(mediaId) ?: return null
        val book = snapshot?.findBook(parsed.first) ?: return null
        val chapter = book.chapters.firstOrNull { it.index == parsed.second } ?: return null
        playableChapterItem(book, chapter, strings)
      }
      else -> null
    }
  }

  private fun parseChapterMediaId(mediaId: String): Pair<String, Int>? {
    if (!mediaId.startsWith(CHAPTER_PREFIX)) return null
    val body = mediaId.removePrefix(CHAPTER_PREFIX)
    val separator = body.lastIndexOf(':')
    if (separator <= 0 || separator >= body.lastIndex) return null
    val fileId = body.substring(0, separator)
    val index = body.substring(separator + 1).toIntOrNull() ?: return null
    return fileId to index
  }

  private fun emitPlayForMediaId(mediaId: String): Boolean {
    val snapshot = CarAudioStore.snapshot ?: return false
    when {
      mediaId.startsWith(BOOK_PREFIX) -> {
        val fileId = mediaId.removePrefix(BOOK_PREFIX)
        val book = snapshot.findBook(fileId) ?: return false
        CarAudioStore.emitPlayBook(book.bookId, book.fileId, null)
        return true
      }
      mediaId.startsWith(CHAPTER_PREFIX) -> {
        val (fileId, chapterIndex) = parseChapterMediaId(mediaId) ?: return false
        val book = snapshot.findBook(fileId) ?: return false
        val chapter = book.chapters.firstOrNull { it.index == chapterIndex } ?: return false
        CarAudioStore.emitPlayBook(book.bookId, book.fileId, chapter.startMs)
        return true
      }
      else -> return false
    }
  }

  private inner class LibraryCallback : MediaLibrarySession.Callback {
    /**
     * The service is open to every app, as Android Auto needs it. Only the car, the system and
     * the apps it trusts with media, such as Bluetooth and the Assistant, may see the library.
     *
     * `isAutomotiveController` is left out on purpose: it compares only names that belong to cars
     * with Android built in, and on a phone any app can call itself that.
     */
    private fun isWelcome(session: MediaSession, controller: MediaSession.ControllerInfo) =
      controller.packageName == packageName ||
        controller.isTrusted ||
        session.isMediaNotificationController(controller) ||
        session.isAutoCompanionController(controller)

    override fun onConnect(
      session: MediaSession,
      controller: MediaSession.ControllerInfo,
    ): MediaSession.ConnectionResult {
      if (!isWelcome(session, controller)) return MediaSession.ConnectionResult.reject()

      val sessionCommands = MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS
        .buildUpon()
        .add(SessionCommand(ACTION_SKIP_BACK, Bundle.EMPTY))
        .add(SessionCommand(ACTION_SKIP_FORWARD, Bundle.EMPTY))
        .add(SessionCommand(ACTION_CYCLE_SPEED, Bundle.EMPTY))
        .build()

      val playerCommands = MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS
        .buildUpon()
        .add(Player.COMMAND_PLAY_PAUSE)
        .add(Player.COMMAND_PREPARE)
        .add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
        .add(Player.COMMAND_SEEK_BACK)
        .add(Player.COMMAND_SEEK_FORWARD)
        .add(Player.COMMAND_SEEK_TO_PREVIOUS)
        .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
        .add(Player.COMMAND_SEEK_TO_NEXT)
        .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
        .add(Player.COMMAND_SEEK_TO_MEDIA_ITEM)
        .add(Player.COMMAND_SET_SPEED_AND_PITCH)
        .add(Player.COMMAND_SET_MEDIA_ITEM)
        .build()

      return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
        .setAvailableSessionCommands(sessionCommands)
        .setAvailablePlayerCommands(playerCommands)
        .build()
    }

    override fun onGetLibraryRoot(
      session: MediaLibrarySession,
      browser: MediaSession.ControllerInfo,
      params: LibraryParams?,
    ): ListenableFuture<LibraryResult<MediaItem>> {
      val root = rootItem(CarAudioStore.snapshot)
      val responseParams = LibraryParams.Builder()
        .setExtras(root.mediaMetadata.extras ?: Bundle.EMPTY)
        .build()
      return Futures.immediateFuture(LibraryResult.ofItem(root, responseParams))
    }

    override fun onGetChildren(
      session: MediaLibrarySession,
      browser: MediaSession.ControllerInfo,
      parentId: String,
      page: Int,
      pageSize: Int,
      params: LibraryParams?,
    ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
      val all = childrenFor(parentId, CarAudioStore.snapshot)
      val sliced = if (page >= 0 && pageSize > 0) {
        val from = (page.toLong() * pageSize.toLong()).coerceAtMost(all.size.toLong()).toInt()
        val to = (from.toLong() + pageSize.toLong()).coerceAtMost(all.size.toLong()).toInt()
        all.subList(from, to)
      } else {
        all
      }
      return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(sliced), params))
    }

    override fun onGetItem(
      session: MediaLibrarySession,
      browser: MediaSession.ControllerInfo,
      mediaId: String,
    ): ListenableFuture<LibraryResult<MediaItem>> {
      val item = resolveItem(mediaId, CarAudioStore.snapshot)
        ?: return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
      return Futures.immediateFuture(LibraryResult.ofItem(item, null))
    }

    override fun onSubscribe(
      session: MediaLibrarySession,
      browser: MediaSession.ControllerInfo,
      parentId: String,
      params: LibraryParams?,
    ): ListenableFuture<LibraryResult<Void>> {
      subscribedParents.add(parentId)
      return Futures.immediateFuture(LibraryResult.ofVoid(params))
    }

    override fun onUnsubscribe(
      session: MediaLibrarySession,
      browser: MediaSession.ControllerInfo,
      parentId: String,
    ): ListenableFuture<LibraryResult<Void>> {
      subscribedParents.remove(parentId)
      return Futures.immediateFuture(LibraryResult.ofVoid())
    }

    override fun onAddMediaItems(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      mediaItems: List<MediaItem>,
    ): ListenableFuture<List<MediaItem>> {
      val snapshot = CarAudioStore.snapshot
      val resolved = mediaItems.mapNotNull { requested ->
        resolveItem(requested.mediaId, snapshot)
      }
      return Futures.immediateFuture(resolved)
    }

    override fun onSetMediaItems(
      mediaSession: MediaSession,
      controller: MediaSession.ControllerInfo,
      mediaItems: List<MediaItem>,
      startIndex: Int,
      startPositionMs: Long,
    ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
      val snapshot = CarAudioStore.snapshot
      val resolved = mediaItems.mapNotNull { requested ->
        resolveItem(requested.mediaId, snapshot)
      }
      if (resolved.isEmpty()) {
        return Futures.immediateFuture(
          MediaSession.MediaItemsWithStartPosition(emptyList(), C.INDEX_UNSET, C.TIME_UNSET),
        )
      }
      val resolvedIndex = if (startIndex in resolved.indices) startIndex else 0
      emitPlayForMediaId(resolved[resolvedIndex].mediaId)
      return Futures.immediateFuture(
        MediaSession.MediaItemsWithStartPosition(resolved, resolvedIndex, startPositionMs),
      )
    }

    override fun onCustomCommand(
      session: MediaSession,
      controller: MediaSession.ControllerInfo,
      customCommand: SessionCommand,
      args: Bundle,
    ): ListenableFuture<SessionResult> {
      return when (customCommand.customAction) {
        ACTION_SKIP_BACK -> {
          CarAudioStore.emitCommand("skipBackward")
          Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }
        ACTION_SKIP_FORWARD -> {
          CarAudioStore.emitCommand("skipForward")
          Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }
        ACTION_CYCLE_SPEED -> {
          CarAudioStore.emitCommand("setRate")
          Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }
        else -> super.onCustomCommand(session, controller, customCommand, args)
      }
    }
  }

  companion object {
    const val SESSION_ID = "HootshelfCarAudioSession"
    const val ROOT_ID = "root"
    const val TAB_CONTINUE = "tab:continue"
    const val TAB_LISTENING = "tab:listening"
    const val TAB_DOWNLOADED = "tab:downloaded"
    const val CHAPTERS_PREFIX = "chapters:"
    const val BOOK_PREFIX = "book:"
    const val CHAPTER_PREFIX = "chapter:"
    const val EMPTY_MESSAGE_ID = "empty:message"

    const val ACTION_SKIP_BACK = "expo.modules.caraudio.ACTION_SKIP_BACK"
    const val ACTION_SKIP_FORWARD = "expo.modules.caraudio.ACTION_SKIP_FORWARD"
    const val ACTION_CYCLE_SPEED = "expo.modules.caraudio.ACTION_CYCLE_SPEED"
  }
}
