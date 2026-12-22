import Foundation

/// What JavaScript gave each job not yet answered, by the job's id, kept for the next launch.
struct JobNotes {
  private static let key = "hootshelf.backgroundDownloads"

  let defaults: UserDefaults

  var all: [String: String] {
    defaults.dictionary(forKey: Self.key) as? [String: String] ?? [:]
  }

  /// Nil forgets the job.
  func set(_ meta: String?, for id: String) {
    var notes = all
    notes[id] = meta
    defaults.set(notes, forKey: Self.key)
  }

  /// A job answered or cancelled meanwhile stays forgotten.
  func replace(_ meta: String, for id: String) {
    if all[id] != nil {
      set(meta, for: id)
    }
  }

  func forgetAll() {
    defaults.removeObject(forKey: Self.key)
  }
}
