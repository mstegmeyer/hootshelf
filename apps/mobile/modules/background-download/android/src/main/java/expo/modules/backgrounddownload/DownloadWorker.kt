package expo.modules.backgrounddownload

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.SystemClock
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.cancellation.CancellationException

/**
 * Fetches a job's pieces one after another as a foreground service, so that
 * it goes on while the app is in the background. Each piece is written next
 * to its destination and renamed into place when whole.
 */
class DownloadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
  companion object {
    const val ID = "id"
    const val WRITTEN = "written"
    const val TOTAL = "total"
    const val ERROR = "error"
    private const val CHANNEL = "downloads"
    private val runs = ConcurrentHashMap<String, Mutex>()
  }

  private val notificationId get() = id.hashCode()
  private var lastReport = 0L

  override suspend fun doWork(): Result {
    val jobId = inputData.getString(ID) ?: return Result.failure(workDataOf(ERROR to "cancelled"))
    val job = Jobs.read(applicationContext, jobId) ?: return Result.failure(workDataOf(ERROR to "cancelled"))
    try {
      setForeground(foregroundInfo(job, 0))
    } catch (_: Exception) {
      // Android 12 and later refuse a foreground service started from the background; the work runs without one.
    }
    // A run that was stopped or replaced may still wait for the server, and both write the same file.
    return runs.getOrPut(jobId) { Mutex() }.withLock {
      withContext(Dispatchers.IO) { fetch(job) }
    }
  }

  private suspend fun fetch(job: Job): Result {
    val plan = planDownload(job.pieces, File::exists)
    var done = plan.keep.sumOf { it.size }
    for (piece in plan.start) {
      val partial = File(piece.destination.path + ".download")
      try {
        val connection = URL(piece.url).openConnection() as HttpURLConnection
        connection.connectTimeout = 30_000
        connection.readTimeout = 60_000
        for ((name, value) in job.headers) connection.setRequestProperty(name, value)
        try {
          val status = connection.responseCode
          if (isRefused(status)) return Result.failure(workDataOf(ERROR to "status $status"))
          piece.destination.parentFile?.mkdirs()
          var written = 0L
          connection.inputStream.use { input ->
            FileOutputStream(partial).use { output ->
              val buffer = ByteArray(64 * 1024)
              while (true) {
                currentCoroutineContext().ensureActive()
                val count = input.read(buffer)
                if (count < 0) break
                output.write(buffer, 0, count)
                written += count
                report(job, done + written, force = false)
              }
            }
          }
          done += written
        } finally {
          connection.disconnect()
        }
        if (!partial.renameTo(piece.destination)) {
          piece.destination.delete()
          if (!partial.renameTo(piece.destination)) {
            partial.delete()
            return Result.failure(workDataOf(ERROR to "storage"))
          }
        }
        Jobs.count(applicationContext, job.id, RunEvent.PIECE_COMPLETE)
      } catch (error: CancellationException) {
        partial.delete()
        throw error
      } catch (error: IOException) {
        partial.delete()
        // The connection also breaks when the system stops the run.
        val event = if (isStopped) RunEvent.STOPPED else RunEvent.CONNECTION_LOST
        return if (repeatsAfterLostConnection(Jobs.count(applicationContext, job.id, event))) {
          Result.retry()
        } else {
          Result.failure(workDataOf(ERROR to "network: ${error.message}"))
        }
      }
    }
    report(job, job.total, force = true)
    return Result.success()
  }

  private suspend fun report(job: Job, written: Long, force: Boolean) {
    val now = SystemClock.elapsedRealtime()
    if (!force && now - lastReport < 250) return
    lastReport = now
    setProgress(workDataOf(WRITTEN to written, TOTAL to job.total))
    try {
      val manager = applicationContext.getSystemService(NotificationManager::class.java)
      manager.notify(notificationId, notification(job, written))
    } catch (_: Exception) {
      // Without the permission to post notifications the download goes on unseen.
    }
  }

  private fun foregroundInfo(job: Job, written: Long): ForegroundInfo =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ForegroundInfo(notificationId, notification(job, written), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      ForegroundInfo(notificationId, notification(job, written))
    }

  private fun notification(job: Job, written: Long): Notification {
    val context = applicationContext
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = context.getSystemService(NotificationManager::class.java)
      if (manager.getNotificationChannel(CHANNEL) == null) {
        manager.createNotificationChannel(
          NotificationChannel(CHANNEL, job.channel, NotificationManager.IMPORTANCE_LOW),
        )
      }
      Notification.Builder(context, CHANNEL)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context)
    }
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val open = launch?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val total = job.total
    val percent = if (total > 0) ((written * 100) / total).toInt().coerceIn(0, 100) else 0
    return builder
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle(job.title)
      .setProgress(100, percent, total <= 0)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setContentIntent(open)
      .build()
  }
}
