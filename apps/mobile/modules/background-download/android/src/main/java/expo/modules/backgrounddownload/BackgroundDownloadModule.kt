package expo.modules.backgrounddownload

import android.content.Context
import android.net.Uri
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkRequest
import androidx.work.workDataOf
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.io.File
import java.util.concurrent.TimeUnit

class Piece : Record {
  @Field val url: String = ""

  @Field val destination: String = ""

  @Field val size: Double = 0.0
}

class DownloadOptions : Record {
  @Field val headers: Map<String, String> = emptyMap()

  @Field val cellular: Boolean = true

  @Field val title: String = ""

  @Field val channel: String = ""

  @Field val meta: String = ""
}

class DownloadFailed(message: String) : CodedException("ERR_DOWNLOAD", message, null)

/** Downloads library files through WorkManager, so that they go on while the app is in the background. */
class BackgroundDownloadModule : Module() {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private val workManager get() = WorkManager.getInstance(context)

  private fun uniqueName(id: String) = "download-$id"

  override fun definition() = ModuleDefinition {
    Name("BackgroundDownload")

    Events("progress")

    // The jobs started and not yet answered to JavaScript, such as those that
    // finished while the app was not running.
    Function("jobs") {
      Jobs.all(context).map { mapOf("id" to it.id, "meta" to it.meta) }
    }

    AsyncFunction("download") { id: String, pieces: List<Piece>, options: DownloadOptions, promise: Promise ->
      download(id, pieces, options, promise)
    }

    // Replaces what `jobs` answers for a job; one that is gone stays gone.
    Function("setMeta") { id: String, meta: String ->
      Jobs.setMeta(context, id, meta)
    }

    Function("cancel") { id: String ->
      workManager.cancelUniqueWork(uniqueName(id))
      Jobs.delete(context, id)
    }

    Function("cancelAll") {
      workManager.cancelAllWorkByTag(TAG)
      Jobs.deleteAll(context)
    }

    OnDestroy {
      scope.cancel()
    }
  }

  private fun download(id: String, pieces: List<Piece>, options: DownloadOptions, promise: Promise) {
    val context = context
    // The folder of src/features/downloads/files.ts: names in a destination come from the server.
    val folder = File(context.filesDir, "downloads")
    if (pieces.any { !isInside(fileOf(it.destination), folder) }) {
      promise.reject(DownloadFailed("invalid address"))
      return
    }
    if (pieces.isEmpty()) {
      Jobs.delete(context, id)
      promise.resolve(null)
      return
    }
    val running = workManager.getWorkInfosForUniqueWork(uniqueName(id)).get()
      .firstOrNull { !it.state.isFinished }
    val workId = if (running != null && goesOn(Jobs.read(context, id), options.cellular)) {
      Jobs.setMeta(context, id, options.meta)
      running.id
    } else {
      Jobs.write(
        context,
        Job(
          id = id,
          pieces = pieces.map { JobPiece(it.url, fileOf(it.destination), it.size.toLong()) },
          headers = options.headers,
          cellular = options.cellular,
          title = options.title,
          channel = options.channel,
          meta = options.meta,
        ),
      )
      val request = OneTimeWorkRequestBuilder<DownloadWorker>()
        .setInputData(workDataOf(DownloadWorker.ID to id))
        .setConstraints(
          Constraints.Builder()
            .setRequiredNetworkType(if (options.cellular) NetworkType.CONNECTED else NetworkType.UNMETERED)
            .build(),
        )
        // The wait before a repeat grows with every run, also one the system stopped; doubling it would soon reach hours.
        .setBackoffCriteria(
          BackoffPolicy.LINEAR,
          WorkRequest.DEFAULT_BACKOFF_DELAY_MILLIS,
          TimeUnit.MILLISECONDS,
        )
        .addTag(TAG)
        .build()
      workManager.enqueueUniqueWork(uniqueName(id), ExistingWorkPolicy.REPLACE, request).result.get()
      request.id
    }
    val asked = pieces.map { fileOf(it.destination) }.toSet()
    val jobPieces = Jobs.read(context, id)?.pieces ?: emptyList()
    scope.launch {
      var sent = -1L
      val finished = workManager.getWorkInfoByIdFlow(workId).first { info ->
        if (info == null) return@first true
        val written = info.progress.getLong(DownloadWorker.WRITTEN, -1)
        if (written >= 0 && written != sent) {
          sent = written
          sendEvent(
            "progress",
            mapOf(
              "id" to id,
              "bytesWritten" to writtenOf(asked, jobPieces, written).toDouble(),
              "totalBytes" to pieces.sumOf { it.size },
            ),
          )
        }
        info.state.isFinished
      }
      when (finished?.state) {
        WorkInfo.State.SUCCEEDED -> {
          Jobs.delete(context, id)
          promise.resolve(null)
        }
        WorkInfo.State.FAILED -> {
          Jobs.delete(context, id)
          promise.reject(DownloadFailed(finished.outputData.getString(DownloadWorker.ERROR) ?: "failed"))
        }
        else -> promise.reject(DownloadFailed("cancelled"))
      }
    }
  }

  private fun fileOf(uri: String): File =
    if (uri.startsWith("file:")) File(Uri.parse(uri).path ?: uri) else File(uri)

  companion object {
    private const val TAG = "hootshelf-download"
  }
}
