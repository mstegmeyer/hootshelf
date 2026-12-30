package expo.modules.backgrounddownload

import expo.modules.backgrounddownload.RunEvent.CONNECTION_LOST
import expo.modules.backgrounddownload.RunEvent.PIECE_COMPLETE
import expo.modules.backgrounddownload.RunEvent.STOPPED
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class DownloadPlanTest {
  private val pieces = (0..2).map { JobPiece("https://library.test/$it", File("/part/$it.mp3"), 100) }

  private fun planWith(vararg inPlace: String) = planDownload(pieces) { it.path in inPlace }

  private fun job(cellular: Boolean) = Job("book", pieces, emptyMap(), cellular, "", "", "")

  @Test
  fun goesOnOnlyWithTheSameLimit() {
    assertTrue(goesOn(job(cellular = true), cellular = true))
    assertTrue(goesOn(job(cellular = false), cellular = false))
    assertFalse(goesOn(job(cellular = false), cellular = true))
    assertFalse(goesOn(job(cellular = true), cellular = false))
  }

  @Test
  fun replacesAJobThatCannotBeReadAnyMore() {
    assertFalse(goesOn(null, cellular = true))
  }

  @Test
  fun startsEveryPieceWhenNoneIsInPlace() {
    assertEquals(DownloadPlan(keep = emptyList(), start = pieces), planWith())
  }

  @Test
  fun keepsEveryPieceWhenAllAreInPlace() {
    assertEquals(
      DownloadPlan(keep = pieces, start = emptyList()),
      planWith("/part/0.mp3", "/part/1.mp3", "/part/2.mp3"),
    )
  }

  @Test
  fun startsOnlyTheMissingPiece() {
    assertEquals(
      DownloadPlan(keep = listOf(pieces[0], pieces[2]), start = listOf(pieces[1])),
      planWith("/part/0.mp3", "/part/2.mp3"),
    )
  }

  @Test
  fun startsAPieceOfWhichOnlyAPartOrAnotherFileIsLeft() {
    assertEquals(
      DownloadPlan(keep = emptyList(), start = pieces),
      planWith("/part/0.mp3.download", "/part/3.mp3"),
    )
  }

  private fun repeatsAfter(vararg events: RunEvent) = repeatsAfterLostConnection(events.fold(0, ::lostAfter))

  @Test
  fun givesUpAfterThreeLostConnectionsInARow() {
    assertTrue(repeatsAfter(CONNECTION_LOST))
    assertTrue(repeatsAfter(CONNECTION_LOST, CONNECTION_LOST))
    assertFalse(repeatsAfter(CONNECTION_LOST, CONNECTION_LOST, CONNECTION_LOST))
  }

  @Test
  fun doesNotCountRunsTheSystemStopped() {
    assertTrue(repeatsAfter(STOPPED, STOPPED, STOPPED, CONNECTION_LOST))
    assertTrue(repeatsAfter(CONNECTION_LOST, STOPPED, CONNECTION_LOST, STOPPED))
    assertFalse(repeatsAfter(CONNECTION_LOST, STOPPED, CONNECTION_LOST, STOPPED, CONNECTION_LOST))
  }

  @Test
  fun countsAgainFromACompletePiece() {
    assertTrue(repeatsAfter(CONNECTION_LOST, CONNECTION_LOST, PIECE_COMPLETE, CONNECTION_LOST, CONNECTION_LOST))
  }

  @Test
  fun takesOnlyASuccessfulAnswer() {
    for (status in listOf(200, 206, 299)) assertFalse(isRefused(status))
    for (status in listOf(199, 304, 401, 404, 429, 500, 503)) assertTrue(isRefused(status))
  }

  private fun files(vararg indexes: Int) = indexes.map { pieces[it].destination }.toSet()

  @Test
  fun reportsWhatTheJobWroteWhenEveryPieceIsAskedFor() {
    assertEquals(250L, writtenOf(files(0, 1, 2), pieces, written = 250))
  }

  @Test
  fun leavesOutPiecesThatWereCompleteBeforeTheCall() {
    assertEquals(0L, writtenOf(files(1, 2), pieces, written = 100))
    assertEquals(150L, writtenOf(files(1, 2), pieces, written = 250))
    assertEquals(200L, writtenOf(files(1, 2), pieces, written = 300))
  }

  @Test
  fun reportsNothingWhileTheJobsLastReportIsOlderThanTheCompletePieces() {
    assertEquals(0L, writtenOf(files(2), pieces, written = 150))
  }

  @Test
  fun takesOnlyDestinationsInsideTheFolder() {
    val root = Files.createTempDirectory("files").toFile()
    val folder = File(root, "downloads").apply { mkdirs() }
    Files.createSymbolicLink(File(folder, "out").toPath(), root.toPath())

    for (name in listOf("a.epub", "book.part/0.mp3", "book.part/../a.epub")) {
      assertTrue(name, isInside(File(folder, name), folder))
    }
    val outside = listOf("..", "../a.epub", "book.part/../../databases/a", "out/a.epub", "../downloads-other/a.epub")
    for (name in outside) {
      assertFalse(name, isInside(File(folder, name), folder))
    }
    assertFalse(isInside(folder, folder))
    root.deleteRecursively()
  }
}
