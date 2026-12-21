import ExpoModulesCore
import WidgetKit

/**
 * Hands the home-screen widget (`HootshelfWidget`, written by app.config.ts)
 * the app's snapshot, in the app group's `widget` folder.
 */
public class HomeWidgetModule: Module {
  private static let snapshotName = "snapshot.json"

  /** The folder both read, or nil in a build without the app group. */
  private var folder: URL? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "HootshelfAppGroup") as? String,
          let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    return container.appendingPathComponent("widget", isDirectory: true)
  }

  public func definition() -> ModuleDefinition {
    Name("HomeWidget")

    // `covers` maps a file name in the widget's folder to a `file://` URI.
    AsyncFunction("write") { (json: String, covers: [String: String]) in
      guard let folder = self.folder else { return }
      let files = FileManager.default
      try files.createDirectory(at: folder, withIntermediateDirectories: true)
      for (name, source) in covers {
        guard let from = URL(string: source), from.isFileURL else { continue }
        let to = folder.appendingPathComponent(name)
        let size = { (url: URL) in (try? files.attributesOfItem(atPath: url.path)[.size] as? Int) ?? nil }
        if files.fileExists(atPath: to.path), size(to) == size(from) { continue }
        try? files.removeItem(at: to)
        try? files.copyItem(at: from, to: to)
      }
      for name in (try? files.contentsOfDirectory(atPath: folder.path)) ?? []
      where name != Self.snapshotName && covers[name] == nil {
        try? files.removeItem(at: folder.appendingPathComponent(name))
      }
      try Data(json.utf8).write(to: folder.appendingPathComponent(Self.snapshotName), options: .atomic)
      WidgetCenter.shared.reloadAllTimelines()
    }

    AsyncFunction("clear") {
      if let folder = self.folder {
        try? FileManager.default.removeItem(at: folder)
      }
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}
