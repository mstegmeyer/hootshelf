package expo.modules.caraudio

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileNotFoundException

/**
 * Read-only content provider that exposes cached cover thumbnails inside
 * `files/thumbnails/` to Android Auto over `content://<package>.carartwork/<file>`.
 */
class CarArtworkProvider : ContentProvider() {
  override fun onCreate(): Boolean = true

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
    if (mode != "r") {
      throw SecurityException("Only read access is permitted")
    }
    val ctx = context ?: throw FileNotFoundException("Provider context unavailable")
    val file = resolveThumbnailFile(ctx, uri) ?: throw FileNotFoundException("Artwork not found")
    return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
  }

  override fun getType(uri: Uri): String {
    val name = uri.lastPathSegment?.lowercase().orEmpty()
    return when {
      name.endsWith(".webp") -> "image/webp"
      name.endsWith(".jpg") || name.endsWith(".jpeg") -> "image/jpeg"
      name.endsWith(".png") -> "image/png"
      else -> "image/*"
    }
  }

  override fun query(
    uri: Uri,
    projection: Array<out String>?,
    selection: String?,
    selectionArgs: Array<out String>?,
    sortOrder: String?,
  ): Cursor? = null

  override fun insert(uri: Uri, values: ContentValues?): Uri? {
    throw UnsupportedOperationException("CarArtworkProvider is read-only")
  }

  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

  override fun update(
    uri: Uri,
    values: ContentValues?,
    selection: String?,
    selectionArgs: Array<out String>?,
  ): Int = 0

  companion object {
    private const val THUMBNAILS_DIR = "thumbnails"

    fun uriFor(context: Context, coverPath: String?): Uri? {
      if (coverPath.isNullOrBlank()) return null
      val rawName = extractFileName(coverPath) ?: return null
      val dir = File(context.filesDir, THUMBNAILS_DIR)
      val file = File(dir, rawName)
      return try {
        val canonicalDir = dir.canonicalFile
        val canonicalFile = file.canonicalFile
        if (canonicalFile.parentFile != canonicalDir || !canonicalFile.isFile) {
          return null
        }
        Uri.Builder()
          .scheme("content")
          .authority("${context.packageName}.carartwork")
          .appendPath(rawName)
          .build()
      } catch (_: Exception) {
        null
      }
    }

    private fun resolveThumbnailFile(context: Context, uri: Uri): File? {
      val segments = uri.pathSegments
      if (segments.size != 1) return null
      val fileName = segments[0]
      if (!isSafeFileName(fileName)) return null
      val dir = File(context.filesDir, THUMBNAILS_DIR)
      val file = File(dir, fileName)
      return try {
        val canonicalDir = dir.canonicalFile
        val canonicalFile = file.canonicalFile
        if (canonicalFile.parentFile == canonicalDir && canonicalFile.isFile) canonicalFile else null
      } catch (_: Exception) {
        null
      }
    }

    private fun extractFileName(coverPath: String): String? {
      val path = if (coverPath.startsWith("file:")) Uri.parse(coverPath).path else coverPath
      val name = path?.let { File(it).name } ?: return null
      return name.takeIf(::isSafeFileName)
    }

    private fun isSafeFileName(name: String): Boolean =
      name.isNotEmpty() && !name.contains("..") && !name.contains('/') && !name.contains('\\')
  }
}
