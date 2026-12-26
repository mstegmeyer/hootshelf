import Foundation

struct CarChapter: Codable {
  let index: Int
  let title: String
  let startMs: Double
  let durationMs: Double
  let startLabel: String
}

struct CarBook: Codable {
  let bookId: String
  let fileId: String
  let title: String
  let authors: String
  let subtitle: String
  let coverPath: String?
  let durationMs: Double
  let positionMs: Double
  let progress: Double
  let chapters: [CarChapter]
}

struct CarLibraryStrings: Codable {
  let appName: String
  let continueSection: String
  let listeningSection: String
  let downloadedSection: String
  let chapters: String
  let chapterFallback: String
  let nowPlaying: String
  let emptySignedOut: String
  let emptyNoDownloads: String
  let speed: String
  let skipBack: String
  let skipForward: String
  let previousChapter: String
  let nextChapter: String
}

struct CarLibrarySnapshot: Codable {
  let signedIn: Bool
  let strings: CarLibraryStrings
  let continueItem: CarBook?
  let listening: [CarBook]
  let downloaded: [CarBook]
}

struct CarPlaybackState: Codable {
  let bookId: String
  let fileId: String
  let bookTitle: String
  let chapterTitle: String
  let chapterIndex: Int
  let chapterCount: Int
  let authors: String
  let coverPath: String?
  let playing: Bool
  let waiting: Bool
  let rate: Double
  let skipBack: Int
  let skipForward: Int
  let positionMs: Double
  let durationMs: Double
  let chapterStartMs: Double
  let chapterDurationMs: Double
  let chapterElapsedMs: Double
  let canPreviousChapter: Bool
  let canNextChapter: Bool
  let chapters: [CarChapter]
}
