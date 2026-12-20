import ExpoModulesCore
import UIKit

/// Holds a quick-action URL between the app delegate and JavaScript so a cold
/// start is delivered once and a background launch fires immediately.
final class QuickActionsInbox {
  static let shared = QuickActionsInbox()

  private let lock = NSLock()
  private var pendingUrl: String?
  private var launchUrl: String?
  var onAction: ((String) -> Void)?

  func didLaunch(url: String) {
    lock.lock()
    pendingUrl = url
    launchUrl = url
    lock.unlock()
  }

  func perform(url: String) {
    lock.lock()
    if launchUrl == url {
      launchUrl = nil
      lock.unlock()
      return
    }
    let handler = onAction
    if handler == nil {
      pendingUrl = url
    }
    lock.unlock()
    handler?(url)
  }

  func didEnterBackground() {
    lock.lock()
    launchUrl = nil
    lock.unlock()
  }

  func takePendingUrl() -> String? {
    lock.lock()
    let url = pendingUrl
    pendingUrl = nil
    lock.unlock()
    return url
  }
}

/// Receives home-screen quick actions on cold start and from the background.
public class QuickActionsAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    if let item = launchOptions?[.shortcutItem] as? UIApplicationShortcutItem,
       let url = item.userInfo?["url"] as? String {
      QuickActionsInbox.shared.didLaunch(url: url)
    }
    return true
  }

  public func application(
    _ application: UIApplication,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    guard let url = shortcutItem.userInfo?["url"] as? String else {
      completionHandler(false)
      return
    }
    QuickActionsInbox.shared.perform(url: url)
    completionHandler(true)
  }

  public func applicationDidEnterBackground(_ application: UIApplication) {
    QuickActionsInbox.shared.didEnterBackground()
  }
}
