import XCTest

@testable import BackgroundDownload

final class DownloadPlanTests: XCTestCase {
  private let tracks = ["/part/0.mp3", "/part/1.mp3", "/part/2.mp3"]

  private func task(
    _ id: Int,
    _ destination: String,
    job: String = "book",
    cellular: Bool = true,
    state: URLSessionTask.State = .running
  ) -> SessionTask {
    SessionTask(id: id, job: job, destination: destination, cellular: cellular, state: state)
  }

  private func plan(_ tasks: [SessionTask], cellular: Bool = true) -> DownloadPlan {
    planDownload(job: "book", destinations: tracks, cellular: cellular, tasks: tasks)
  }

  func testStartsEveryFileWhenNothingRuns() {
    XCTAssertEqual(plan([]), DownloadPlan(start: [0, 1, 2]))
  }

  func testKeepsEveryTaskWhenAllRun() {
    XCTAssertEqual(
      plan([task(13, tracks[2]), task(11, tracks[0]), task(12, tracks[1])]),
      DownloadPlan(keep: [11: 0, 12: 1, 13: 2])
    )
  }

  func testStartsOnlyTheMissingFile() {
    XCTAssertEqual(
      plan([task(11, tracks[0]), task(13, tracks[2])]),
      DownloadPlan(keep: [11: 0, 13: 2], start: [1])
    )
  }

  func testCancelsATaskForAFileNoLongerAskedFor() {
    XCTAssertEqual(
      plan([task(11, tracks[0]), task(12, tracks[1]), task(13, tracks[2]), task(14, "/part/3.mp3")]),
      DownloadPlan(keep: [11: 0, 12: 1, 13: 2], cancel: [14])
    )
  }

  func testStartsATaskWithAnotherLimitAgain() {
    XCTAssertEqual(
      plan([task(11, tracks[0], cellular: false), task(12, tracks[1])], cellular: true),
      DownloadPlan(keep: [12: 1], start: [0, 2], cancel: [11])
    )
    XCTAssertEqual(
      plan([task(11, tracks[0], cellular: false), task(12, tracks[1])], cellular: false),
      DownloadPlan(keep: [11: 0], start: [1, 2], cancel: [12])
    )
  }

  func testLeavesTheTasksOfOtherJobsAlone() {
    XCTAssertEqual(
      plan([task(21, tracks[0], job: "other"), task(22, "/other/0.mp3", job: "other")]),
      DownloadPlan(start: [0, 1, 2])
    )
  }

  func testKeepsASuspendedTaskButNotAnEndedOne() {
    XCTAssertEqual(
      plan([
        task(11, tracks[0], state: .suspended),
        task(12, tracks[1], state: .canceling),
        task(13, tracks[2], state: .completed),
      ]),
      DownloadPlan(keep: [11: 0], start: [1, 2])
    )
  }

  func testTakesOnlyDestinationsInsideTheFolder() throws {
    let manager = FileManager.default
    let root = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let folder = root.appendingPathComponent("downloads")
    try manager.createDirectory(at: folder, withIntermediateDirectories: true)
    defer { try? manager.removeItem(at: root) }
    try manager.createSymbolicLink(at: folder.appendingPathComponent("out"), withDestinationURL: root)

    for name in ["a.epub", "book.part/0.mp3", "book.part/../a.epub"] {
      XCTAssertTrue(isInside("\(folder.path)/\(name)", folder: folder.path), name)
    }
    for name in ["", "..", "../a.epub", "book.part/../../SQLite/hootshelf.db", "out/a.epub", "out/downloads/../a.epub"] {
      XCTAssertFalse(isInside("\(folder.path)/\(name)", folder: folder.path), name)
    }
    XCTAssertFalse(isInside("\(folder.path)-other/a.epub", folder: folder.path))
  }
}
