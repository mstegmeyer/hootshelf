import ExpoModulesCore

/// Hands the downloads' background session its events after the system woke
/// or relaunched the app for them.
public class BackgroundDownloadAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    guard identifier == Downloader.identifier else {
      completionHandler()
      return
    }
    Downloader.shared.resumeForEvents(completionHandler)
  }
}
