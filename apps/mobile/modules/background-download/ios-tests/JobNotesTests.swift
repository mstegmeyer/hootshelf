import XCTest

@testable import BackgroundDownload

final class JobNotesTests: XCTestCase {
  private let suite = "JobNotesTests"
  private lazy var notes = JobNotes(defaults: UserDefaults(suiteName: suite)!)

  override func tearDown() {
    UserDefaults.standard.removePersistentDomain(forName: suite)
  }

  func testAnswersTheReplacedNote() {
    notes.set("auto", for: "book")
    notes.set("other", for: "another")
    notes.replace("hand", for: "book")
    XCTAssertEqual(notes.all, ["book": "hand", "another": "other"])
  }

  func testDoesNotBringBackAForgottenJob() {
    notes.set("auto", for: "book")
    notes.set(nil, for: "book")
    notes.replace("hand", for: "book")
    XCTAssertEqual(notes.all, [:])
  }

  func testForgetsEveryJob() {
    notes.set("auto", for: "book")
    notes.forgetAll()
    XCTAssertEqual(notes.all, [:])
  }
}
