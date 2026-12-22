package expo.modules.backgrounddownload

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class JobPiece(val url: String, val destination: File, val size: Long)

/** A download as JavaScript asked for it, kept on disk until JavaScript had its answer. */
data class Job(
  val id: String,
  val pieces: List<JobPiece>,
  val headers: Map<String, String>,
  val cellular: Boolean,
  val title: String,
  val channel: String,
  val meta: String,
  /** Connections lost since the last complete piece. */
  val lost: Int = 0,
) {
  val total: Long get() = pieces.sumOf { it.size }
}

/** WorkManager's input holds 10 KB at most, less than an audiobook's track list, so jobs live in files. */
object Jobs {
  private fun folder(context: Context) = File(context.noBackupFilesDir, "background-downloads")

  private fun fileOf(context: Context, id: String) = File(folder(context), "$id.json")

  @Synchronized
  fun write(context: Context, job: Job) {
    val pieces = JSONArray()
    for (piece in job.pieces) {
      pieces.put(
        JSONObject()
          .put("url", piece.url)
          .put("destination", piece.destination.path)
          .put("size", piece.size),
      )
    }
    val json = JSONObject()
      .put("id", job.id)
      .put("pieces", pieces)
      .put("headers", JSONObject(job.headers as Map<*, *>))
      .put("cellular", job.cellular)
      .put("title", job.title)
      .put("channel", job.channel)
      .put("meta", job.meta)
      .put("lost", job.lost)
    folder(context).mkdirs()
    val file = fileOf(context, job.id)
    val partial = File(file.path + ".new")
    partial.writeText(json.toString())
    if (!partial.renameTo(file)) {
      file.delete()
      partial.renameTo(file)
    }
  }

  fun read(context: Context, id: String): Job? {
    val file = fileOf(context, id)
    if (!file.exists()) return null
    return try {
      parse(JSONObject(file.readText()))
    } catch (_: Exception) {
      null
    }
  }

  /** Counts the event and returns the connections lost; a job deleted meanwhile stays deleted. */
  @Synchronized
  internal fun count(context: Context, id: String, event: RunEvent): Int {
    val job = read(context, id) ?: return 0
    val lost = lostAfter(job.lost, event)
    if (lost != job.lost) write(context, job.copy(lost = lost))
    return lost
  }

  /** Replaces what JavaScript gave the job; a job deleted meanwhile stays deleted. */
  @Synchronized
  fun setMeta(context: Context, id: String, meta: String) {
    val job = read(context, id) ?: return
    write(context, job.copy(meta = meta))
  }

  @Synchronized
  fun delete(context: Context, id: String) {
    fileOf(context, id).delete()
  }

  @Synchronized
  fun deleteAll(context: Context) {
    folder(context).deleteRecursively()
  }

  fun all(context: Context): List<Job> =
    folder(context).listFiles { file -> file.name.endsWith(".json") }
      ?.mapNotNull { file ->
        try {
          parse(JSONObject(file.readText()))
        } catch (_: Exception) {
          null
        }
      }
      ?: emptyList()

  private fun parse(json: JSONObject): Job {
    val pieces = json.getJSONArray("pieces")
    val headers = json.getJSONObject("headers")
    return Job(
      id = json.getString("id"),
      pieces = (0 until pieces.length()).map { index ->
        val piece = pieces.getJSONObject(index)
        JobPiece(piece.getString("url"), File(piece.getString("destination")), piece.getLong("size"))
      },
      headers = headers.keys().asSequence().associateWith { headers.getString(it) },
      cellular = json.getBoolean("cellular"),
      title = json.getString("title"),
      channel = json.getString("channel"),
      meta = json.getString("meta"),
      lost = json.optInt("lost"),
    )
  }
}
