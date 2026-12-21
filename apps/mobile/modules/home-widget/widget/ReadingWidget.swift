import SwiftUI
import UIKit
import WidgetKit

// The WidgetKit extension `HootshelfWidget`. app.config.ts copies this file
// into ios/ at prebuild and writes `WidgetTheme.swift` beside it, with the
// texts of packages/locales and the colours of src/theme.ts. It reads only
// the snapshot the app writes (src/data/widget.ts), never the network.

struct SnapshotBook: Decodable, Identifiable {
  let id: String
  let title: String
  let authors: String
  let progress: String
  /** From 0 to 1, or nil when the book's length is not known. */
  let share: Double?
  let cover: String?
  /** Missing in a snapshot an older app wrote. */
  let letter: String?
  let tile: String?
  let url: String
}

struct Snapshot: Decodable {
  let empty: String
  let books: [SnapshotBook]
}

enum SnapshotStore {
  static var folder: URL? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "HootshelfAppGroup") as? String,
          let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    return container.appendingPathComponent("widget", isDirectory: true)
  }

  static func read() -> Snapshot? {
    guard let file = folder?.appendingPathComponent("snapshot.json"),
          let data = try? Data(contentsOf: file)
    else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
  }

  /** The cover, scaled down: a widget has little memory. */
  static func cover(_ name: String?) -> UIImage? {
    guard let name, let file = folder?.appendingPathComponent(name),
          let image = UIImage(contentsOfFile: file.path)
    else { return nil }
    return image.preparingThumbnail(of: CGSize(width: 120, height: 180)) ?? image
  }
}

struct ReadingEntry: TimelineEntry {
  let date: Date
  /** Nil when signed out or before the app first ran. */
  let snapshot: Snapshot?
}

struct ReadingProvider: TimelineProvider {
  /** For the widget gallery and while loading. */
  private static let sample = Snapshot(
    empty: "",
    books: [
      SnapshotBook(id: "sample", title: "Hootshelf", authors: "", progress: " ", share: 0.4, cover: nil, letter: "H", tile: "#2e4a62", url: "hootshelf://"),
    ]
  )

  func placeholder(in _: Context) -> ReadingEntry {
    ReadingEntry(date: .now, snapshot: Self.sample)
  }

  func getSnapshot(in context: Context, completion: @escaping (ReadingEntry) -> Void) {
    let snapshot = SnapshotStore.read()
    completion(ReadingEntry(date: .now, snapshot: snapshot ?? (context.isPreview ? Self.sample : nil)))
  }

  // The app reloads the timeline whenever the snapshot changes.
  func getTimeline(in _: Context, completion: @escaping (Timeline<ReadingEntry>) -> Void) {
    completion(Timeline(entries: [ReadingEntry(date: .now, snapshot: SnapshotStore.read())], policy: .never))
  }
}

extension Color {
  /** `#rrggbb`; a colour the app wrote, so a malformed one falls back to grey. */
  init(hex: String) {
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    guard digits.count == 6, let value = UInt32(digits, radix: 16) else {
      self = .gray
      return
    }
    self.init(
      red: Double((value >> 16) & 0xff) / 255,
      green: Double((value >> 8) & 0xff) / 255,
      blue: Double(value & 0xff) / 255
    )
  }
}

struct CoverView: View {
  let book: SnapshotBook
  let width: CGFloat

  var body: some View {
    Group {
      if let image = SnapshotStore.cover(book.cover) {
        Image(uiImage: image).resizable().aspectRatio(contentMode: .fill)
      } else {
        Color(hex: book.tile ?? "")
          .overlay {
            Text(book.letter ?? "")
              .font(.system(size: width * 0.6, design: .serif).weight(.bold))
              .foregroundStyle(.white)
              .minimumScaleFactor(0.5)
          }
      }
    }
    .frame(width: width, height: width * 1.5)
    .clipShape(RoundedRectangle(cornerRadius: 3))
    .accessibilityHidden(true)
  }
}

struct ProgressLine: View {
  let book: SnapshotBook

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(book.progress)
        .font(.caption)
        .foregroundStyle(WidgetColors.inkMuted)
        .lineLimit(1)
      if let share = book.share {
        ProgressView(value: share).tint(WidgetColors.accent)
      }
    }
  }
}

struct SmallReadingView: View {
  let book: SnapshotBook

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      CoverView(book: book, width: 40)
      Spacer(minLength: 0)
      Text(book.title)
        .font(.system(.subheadline, design: .serif).weight(.semibold))
        .foregroundStyle(WidgetColors.ink)
        .lineLimit(2)
      ProgressLine(book: book)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
    .widgetURL(URL(string: book.url))
  }
}

struct MediumReadingView: View {
  let books: [SnapshotBook]

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      ForEach(books.prefix(3)) { book in
        Link(destination: URL(string: book.url) ?? URL(string: "hootshelf://")!) {
          HStack(spacing: 10) {
            CoverView(book: book, width: 26)
            VStack(alignment: .leading, spacing: 2) {
              Text(book.title)
                .font(.system(.subheadline, design: .serif).weight(.semibold))
                .foregroundStyle(WidgetColors.ink)
                .lineLimit(1)
              ProgressLine(book: book)
            }
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}

struct ReadingWidgetView: View {
  @Environment(\.widgetFamily) private var family
  let entry: ReadingEntry

  var body: some View {
    Group {
      if let snapshot = entry.snapshot, let first = snapshot.books.first {
        if family == .systemSmall {
          SmallReadingView(book: first)
        } else {
          MediumReadingView(books: snapshot.books)
        }
      } else {
        Text(entry.snapshot?.empty ?? WidgetTexts.signedOut)
          .font(.footnote)
          .foregroundStyle(WidgetColors.inkMuted)
          .multilineTextAlignment(.center)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .containerBackground(for: .widget) { WidgetColors.ground }
  }
}

struct ReadingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HootshelfReading", provider: ReadingProvider()) { entry in
      ReadingWidgetView(entry: entry)
    }
    .configurationDisplayName(WidgetTexts.name)
    .description(WidgetTexts.description)
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

@main
struct HootshelfWidgetBundle: WidgetBundle {
  var body: some Widget {
    ReadingWidget()
  }
}
