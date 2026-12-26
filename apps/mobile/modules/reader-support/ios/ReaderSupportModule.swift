import ExpoModulesCore
import UIKit

public class ReaderSupportModule: Module {
  private var centerTaps: NSObjectProtocol?
  private var viewports: NSObjectProtocol?
  private var pages: NSObjectProtocol?
  private var selections: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("ReaderSupport")
    Events("onCenterTap", "onVisibleRange", "onPage", "onSelection")

    OnStartObserving("onCenterTap") {
      self.centerTaps = NotificationCenter.default.addObserver(
        forName: Notification.Name("HootshelfReaderCenterTap"), object: nil, queue: .main
      ) { [weak self] _ in self?.sendEvent("onCenterTap", [:]) }
    }
    OnStopObserving("onCenterTap") {
      if let token = self.centerTaps { NotificationCenter.default.removeObserver(token) }
      self.centerTaps = nil
    }
    OnStartObserving("onVisibleRange") {
      self.viewports = NotificationCenter.default.addObserver(
        forName: Notification.Name("HootshelfReaderViewport"), object: nil, queue: .main
      ) { [weak self] note in
        guard let start = note.userInfo?["start"] as? Double, let end = note.userInfo?["end"] as? Double else { return }
        self?.sendEvent("onVisibleRange", ["start": start, "end": end])
      }
    }
    OnStopObserving("onVisibleRange") {
      if let token = self.viewports { NotificationCenter.default.removeObserver(token) }
      self.viewports = nil
    }

    OnStartObserving("onPage") {
      self.pages = NotificationCenter.default.addObserver(
        forName: Notification.Name("HootshelfReaderPage"), object: nil, queue: .main
      ) { [weak self] note in
        guard let page = note.userInfo as? [String: Any] else { return }
        self?.sendEvent("onPage", page)
      }
    }
    OnStopObserving("onPage") {
      if let token = self.pages { NotificationCenter.default.removeObserver(token) }
      self.pages = nil
    }

    OnStartObserving("onSelection") {
      self.selections = NotificationCenter.default.addObserver(
        forName: Notification.Name("HootshelfReaderSelection"), object: nil, queue: .main
      ) { [weak self] note in
        guard let selection = note.userInfo as? [String: Any] else { return }
        self?.sendEvent("onSelection", selection)
      }
    }
    OnStopObserving("onSelection") {
      if let token = self.selections { NotificationCenter.default.removeObserver(token) }
      self.selections = nil
    }

    // The screen's traits follow the device, while the app's windows are held light by UIUserInterfaceStyle.
    AsyncFunction("deviceAppearance") { () -> String in
      let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene
      return scene?.screen.traitCollection.userInterfaceStyle == .dark ? "dark" : "light"
    }.runOnQueue(.main)

    View(ReaderAppearanceView.self) {
      Prop("dark") { (view: ReaderAppearanceView, dark: Bool?) in
        view.overrideUserInterfaceStyle = dark.map { $0 ? .dark : .light } ?? .unspecified
      }
    }
  }
}

/// Draws the system's controls inside it for the reader's theme instead of the device's appearance. Only for the
/// controls themselves: `react-native-screens` reports a sheet's own appearance to React Native as the device's.
public final class ReaderAppearanceView: ExpoView {}
