package expo.modules.caraudio

import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

data class CarChapter(
  val index: Int,
  val title: String,
  val startMs: Long,
  val durationMs: Long,
  val startLabel: String,
)

data class CarBook(
  val bookId: String,
  val fileId: String,
  val title: String,
  val authors: String,
  val subtitle: String,
  val coverPath: String?,
  val durationMs: Long,
  val positionMs: Long,
  val progress: Double,
  val chapters: List<CarChapter>,
)

data class CarLibraryStrings(
  val appName: String,
  val continueSection: String,
  val listeningSection: String,
  val downloadedSection: String,
  val chapters: String,
  val chapterFallback: String,
  val nowPlaying: String,
  val emptySignedOut: String,
  val emptyNoDownloads: String,
  val speed: String,
  val skipBack: String,
  val skipForward: String,
  val previousChapter: String,
  val nextChapter: String,
)

data class CarLibrarySnapshot(
  val signedIn: Boolean,
  val strings: CarLibraryStrings,
  val continueItem: CarBook?,
  val listening: List<CarBook>,
  val downloaded: List<CarBook>,
) {
  fun findBook(fileId: String): CarBook? {
    continueItem?.takeIf { it.fileId == fileId }?.let { return it }
    listening.firstOrNull { it.fileId == fileId }?.let { return it }
    return downloaded.firstOrNull { it.fileId == fileId }
  }
}

data class CarPlaybackState(
  val bookId: String,
  val fileId: String,
  val bookTitle: String,
  val chapterTitle: String,
  val chapterIndex: Int,
  val chapterCount: Int,
  val authors: String,
  val coverPath: String?,
  val playing: Boolean,
  val waiting: Boolean,
  val rate: Double,
  val skipBack: Int,
  val skipForward: Int,
  val positionMs: Long,
  val durationMs: Long,
  val chapterStartMs: Long,
  val chapterDurationMs: Long,
  val chapterElapsedMs: Long,
  val canPreviousChapter: Boolean,
  val canNextChapter: Boolean,
  val chapters: List<CarChapter>,
)

internal object CarAudioJson {
  fun parseSnapshot(raw: String): CarLibrarySnapshot? =
    try {
      val json = JSONObject(raw)
      CarLibrarySnapshot(
        signedIn = json.optBoolean("signedIn", false),
        strings = parseStrings(json.optJSONObject("strings") ?: JSONObject()),
        continueItem = json.nullableObject("continueItem")?.let(::parseBook),
        listening = parseBooks(json.optJSONArray("listening")),
        downloaded = parseBooks(json.optJSONArray("downloaded")),
      )
    } catch (_: Exception) {
      null
    }

  fun parsePlayback(raw: String?): CarPlaybackState? {
    if (raw.isNullOrBlank()) return null
    return try {
      val json = JSONObject(raw)
      val bookId = json.stringOrEmpty("bookId")
      val fileId = json.stringOrEmpty("fileId")
      if (bookId.isEmpty() || fileId.isEmpty()) return null
      CarPlaybackState(
        bookId = bookId,
        fileId = fileId,
        bookTitle = json.stringOrEmpty("bookTitle"),
        chapterTitle = json.stringOrEmpty("chapterTitle"),
        chapterIndex = json.optInt("chapterIndex", 0),
        chapterCount = json.optInt("chapterCount", 0),
        authors = json.stringOrEmpty("authors"),
        coverPath = json.nullableString("coverPath"),
        playing = json.optBoolean("playing", false),
        waiting = json.optBoolean("waiting", false),
        rate = json.finiteDouble("rate", 1.0).coerceIn(0.25, 4.0),
        skipBack = json.getInt("skipBack"),
        skipForward = json.getInt("skipForward"),
        positionMs = json.msLong("positionMs"),
        durationMs = json.msLong("durationMs"),
        chapterStartMs = json.msLong("chapterStartMs"),
        chapterDurationMs = json.msLong("chapterDurationMs"),
        chapterElapsedMs = json.msLong("chapterElapsedMs"),
        canPreviousChapter = json.optBoolean("canPreviousChapter", false),
        canNextChapter = json.optBoolean("canNextChapter", false),
        chapters = parseChapters(json.optJSONArray("chapters")),
      )
    } catch (_: Exception) {
      null
    }
  }

  private fun parseStrings(json: JSONObject): CarLibraryStrings =
    CarLibraryStrings(
      appName = json.stringOrEmpty("appName"),
      continueSection = json.stringOrEmpty("continueSection"),
      listeningSection = json.stringOrEmpty("listeningSection"),
      downloadedSection = json.stringOrEmpty("downloadedSection"),
      chapters = json.stringOrEmpty("chapters"),
      chapterFallback = json.stringOrEmpty("chapterFallback"),
      nowPlaying = json.stringOrEmpty("nowPlaying"),
      emptySignedOut = json.stringOrEmpty("emptySignedOut"),
      emptyNoDownloads = json.stringOrEmpty("emptyNoDownloads"),
      speed = json.stringOrEmpty("speed"),
      skipBack = json.stringOrEmpty("skipBack"),
      skipForward = json.stringOrEmpty("skipForward"),
      previousChapter = json.stringOrEmpty("previousChapter"),
      nextChapter = json.stringOrEmpty("nextChapter"),
    )

  private fun parseBooks(array: JSONArray?): List<CarBook> {
    if (array == null) return emptyList()
    val result = ArrayList<CarBook>(array.length())
    for (i in 0 until array.length()) {
      val item = array.optJSONObject(i) ?: continue
      result.add(parseBook(item))
    }
    return result
  }

  private fun parseBook(json: JSONObject): CarBook =
    CarBook(
      bookId = json.stringOrEmpty("bookId"),
      fileId = json.stringOrEmpty("fileId"),
      title = json.stringOrEmpty("title"),
      authors = json.stringOrEmpty("authors"),
      subtitle = json.stringOrEmpty("subtitle"),
      coverPath = json.nullableString("coverPath"),
      durationMs = json.msLong("durationMs"),
      positionMs = json.msLong("positionMs"),
      progress = json.finiteDouble("progress", 0.0).coerceIn(0.0, 1.0),
      chapters = parseChapters(json.optJSONArray("chapters")),
    )

  private fun parseChapters(array: JSONArray?): List<CarChapter> {
    if (array == null) return emptyList()
    val result = ArrayList<CarChapter>(array.length())
    for (i in 0 until array.length()) {
      val item = array.optJSONObject(i) ?: continue
      result.add(
        CarChapter(
          index = item.optInt("index", i),
          title = item.stringOrEmpty("title"),
          startMs = item.msLong("startMs"),
          durationMs = item.msLong("durationMs"),
          startLabel = item.stringOrEmpty("startLabel"),
        ),
      )
    }
    return result
  }

  private fun JSONObject.stringOrEmpty(key: String): String =
    if (isNull(key)) "" else optString(key, "")

  private fun JSONObject.nullableString(key: String): String? =
    if (isNull(key)) null else optString(key, "").takeIf { it.isNotEmpty() }

  private fun JSONObject.nullableObject(key: String): JSONObject? =
    if (isNull(key)) null else optJSONObject(key)

  private fun JSONObject.finiteDouble(key: String, fallback: Double): Double {
    val value = optDouble(key, fallback)
    return if (value.isNaN() || value.isInfinite()) fallback else value
  }

  private fun JSONObject.msLong(key: String): Long =
    finiteDouble(key, 0.0).toLong().coerceAtLeast(0L)
}

internal fun formatCarSpeed(rate: Double): String {
  val rounded = String.format(Locale.US, "%.2f", rate)
  return rounded.trimEnd('0').trimEnd('.')
}
