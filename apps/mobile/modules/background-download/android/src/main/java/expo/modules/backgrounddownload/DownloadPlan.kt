package expo.modules.backgrounddownload

import java.io.File

/**
 * Whether a job still running goes on for a call with this limit. Otherwise a
 * new one takes its place and keeps the pieces already there.
 */
internal fun goesOn(running: Job?, cellular: Boolean) = running?.cellular == cellular

/** Whether `file`, with `..` and links resolved, is inside `folder`. */
internal fun isInside(file: File, folder: File) =
  file.canonicalPath.startsWith(folder.canonicalPath + File.separator)

/** What a run of the worker does with the pieces of its job. */
internal data class DownloadPlan(val keep: List<JobPiece>, val start: List<JobPiece>)

/** A piece in place is from an earlier attempt of the same job, and whole. */
internal fun planDownload(pieces: List<JobPiece>, inPlace: (File) -> Boolean): DownloadPlan {
  val (keep, start) = pieces.partition { inPlace(it.destination) }
  return DownloadPlan(keep, start)
}

private const val ATTEMPTS = 3

/** What a run of the worker meets that decides how long its job goes on. */
internal enum class RunEvent { PIECE_COMPLETE, CONNECTION_LOST, STOPPED }

/**
 * The connections a job lost since its last complete piece. WorkManager's own
 * count would not do: it also counts the runs that the system stopped.
 */
internal fun lostAfter(lost: Int, event: RunEvent) = when (event) {
  RunEvent.PIECE_COMPLETE -> 0
  RunEvent.CONNECTION_LOST -> lost + 1
  RunEvent.STOPPED -> lost
}

internal fun repeatsAfterLostConnection(lost: Int) = lost < ATTEMPTS

/** Whether the server's answer ends the job at once, without a repeat. */
internal fun isRefused(status: Int) = status !in 200..299

/**
 * What a call is told of the bytes a job has written. A job of an earlier
 * launch also counts the files that were complete before the call, which no
 * longer asks for them.
 */
internal fun writtenOf(asked: Set<File>, job: List<JobPiece>, written: Long): Long =
  (written - job.filter { it.destination !in asked }.sumOf { it.size }).coerceAtLeast(0)
