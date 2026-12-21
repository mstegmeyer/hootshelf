package expo.modules.homewidget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import org.json.JSONObject
import java.io.File

data class WidgetBook(
  val id: String,
  val title: String,
  val authors: String,
  val progress: String,
  /** From 0 to 1, or null when the book's length is not known. */
  val share: Double?,
  val cover: String?,
  /** The first letter of the title and the tile colour (`#rrggbb`) drawn when there is no cover. */
  val letter: String,
  val tile: String,
  val url: String,
)

data class WidgetSnapshot(val empty: String, val books: List<WidgetBook>)

/**
 * The snapshot the app writes (`src/data/widget.ts`) and the covers it names,
 * in `files/widget/`. The widgets read only this, never the network.
 */
object WidgetStore {
  private const val SNAPSHOT = "snapshot.json"

  private fun folder(context: Context) = File(context.filesDir, "widget")

  /** Replaces the snapshot and keeps only the covers in `covers` (file name to source path). */
  fun write(context: Context, json: String, covers: Map<String, String>) {
    val folder = folder(context)
    folder.mkdirs()
    for ((name, source) in covers) {
      val from = File(source)
      val to = File(folder, name)
      if (from.isFile && (!to.isFile || to.length() != from.length())) {
        from.copyTo(to, overwrite = true)
      }
    }
    folder.listFiles()?.forEach { file ->
      if (file.name != SNAPSHOT && file.name !in covers) file.delete()
    }
    val temporary = File(folder, "$SNAPSHOT.part")
    temporary.writeText(json)
    temporary.renameTo(File(folder, SNAPSHOT))
  }

  fun clear(context: Context) {
    folder(context).deleteRecursively()
  }

  fun read(context: Context): WidgetSnapshot? {
    val file = File(folder(context), SNAPSHOT)
    if (!file.isFile) return null
    return try {
      val root = JSONObject(file.readText())
      val list = root.getJSONArray("books")
      val books = (0 until list.length()).map { index ->
        val book = list.getJSONObject(index)
        WidgetBook(
          id = book.getString("id"),
          title = book.getString("title"),
          authors = book.optString("authors"),
          progress = book.optString("progress"),
          share = if (book.isNull("share")) null else book.getDouble("share"),
          cover = if (book.isNull("cover")) null else book.getString("cover"),
          letter = book.optString("letter"),
          tile = book.optString("tile"),
          url = book.getString("url"),
        )
      }
      WidgetSnapshot(root.optString("empty"), books)
    } catch (_: Exception) {
      null
    }
  }

  /** The cover, scaled down to about `height` pixels: a widget's views share a small memory budget. */
  fun cover(context: Context, name: String, height: Int): Bitmap? {
    val file = File(folder(context), name)
    if (!file.isFile) return null
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, bounds)
    var sample = 1
    while (bounds.outHeight / (sample * 2) >= height) sample *= 2
    return BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sample })
  }
}
