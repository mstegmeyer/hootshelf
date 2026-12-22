package expo.modules.backgrounddownload

import java.io.File

/** What a run of the worker does with the pieces of its job. */
internal data class DownloadPlan(val keep: List<JobPiece>, val start: List<JobPiece>)

/** A piece in place is from an earlier attempt of the same job, and whole. */
internal fun planDownload(pieces: List<JobPiece>, inPlace: (File) -> Boolean): DownloadPlan {
  val (keep, start) = pieces.partition { inPlace(it.destination) }
  return DownloadPlan(keep, start)
}

private const val ATTEMPTS = 3

/** Whether a run that lost the connection is repeated; `attempt` counts from 0. */
internal fun repeatsAfterLostConnection(attempt: Int) = attempt + 1 < ATTEMPTS

/** Whether the server's answer ends the job at once, without a repeat. */
internal fun isRefused(status: Int) = status !in 200..299

/**
 * What a call is told of the bytes a job has written. A job of an earlier
 * launch also counts the files that were complete before the call, which no
 * longer asks for them.
 */
internal fun writtenOf(asked: Set<File>, job: List<JobPiece>, written: Long): Long =
  (written - job.filter { it.destination !in asked }.sumOf { it.size }).coerceAtLeast(0)
