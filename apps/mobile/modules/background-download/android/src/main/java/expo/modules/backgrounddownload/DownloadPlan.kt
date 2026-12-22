package expo.modules.backgrounddownload

import java.io.File

/**
 * Whether a job still running goes on for a call with this limit. Otherwise a
 * new one takes its place and keeps the pieces already there.
 */
internal fun goesOn(running: Job?, cellular: Boolean) = running?.cellular == cellular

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
