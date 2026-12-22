package expo.modules.backgrounddownload

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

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

  @Test
  fun repeatsTwiceAfterALostConnectionThenGivesUp() {
    assertTrue(repeatsAfterLostConnection(0))
    assertTrue(repeatsAfterLostConnection(1))
    assertFalse(repeatsAfterLostConnection(2))
    assertFalse(repeatsAfterLostConnection(3))
  }

  @Test
  fun takesOnlyASuccessfulAnswer() {
    for (status in listOf(200, 206, 299)) assertFalse(isRefused(status))
    for (status in listOf(199, 304, 401, 404, 429, 500, 503)) assertTrue(isRefused(status))
  }
}
