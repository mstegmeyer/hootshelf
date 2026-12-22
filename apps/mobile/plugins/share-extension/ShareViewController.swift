import UIKit
import UniformTypeIdentifiers

@objc(ShareViewController)
final class ShareViewController: UIViewController {
  private var handled = false

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !handled else { return }
    handled = true
    handleSharedItems()
  }

  private func handleSharedItems() {
    guard let items = extensionContext?.inputItems as? [NSExtensionItem] else {
      finish()
      return
    }

    var sharedUrl: String?
    var sharedText: String?
    var sharedTitle: String?
    var sharedIsbn: String?
    let group = DispatchGroup()

    for item in items {
      if sharedTitle == nil, let title = item.attributedTitle?.string.trimmingCharacters(in: .whitespacesAndNewlines), !title.isEmpty {
        sharedTitle = title
      }
      if sharedText == nil, let content = item.attributedContentText?.string.trimmingCharacters(in: .whitespacesAndNewlines), !content.isEmpty {
        sharedText = content
      }
      for provider in item.attachments ?? [] {
        if provider.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier) {
          group.enter()
          provider.loadItem(forTypeIdentifier: UTType.propertyList.identifier, options: nil) { data, _ in
            defer { group.leave() }
            guard let dict = data as? [String: Any],
                  let results = dict[NSExtensionJavaScriptPreprocessingResultsKey] as? [String: Any] else {
              return
            }
            if let pageUrl = results["url"] as? String, !pageUrl.isEmpty {
              sharedUrl = pageUrl
            }
            if let pageTitle = results["title"] as? String, !pageTitle.isEmpty {
              sharedTitle = pageTitle
            }
            if let isbn = results["isbn"] as? String, !isbn.isEmpty {
              sharedIsbn = isbn
            }
          }
        } else if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
          group.enter()
          provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { data, _ in
            defer { group.leave() }
            if sharedUrl == nil {
              if let url = data as? URL {
                sharedUrl = url.absoluteString
              } else if let str = data as? String {
                sharedUrl = str
              }
            }
          }
        } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
          group.enter()
          provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { data, _ in
            defer { group.leave() }
            if let str = data as? String {
              sharedText = str
            }
          }
        }
      }
    }

    group.notify(queue: .main) {
      var components = URLComponents()
      components.scheme = "hootshelf"
      components.host = "share"
      var queryItems: [URLQueryItem] = []
      if let url = sharedUrl?.trimmingCharacters(in: .whitespacesAndNewlines), !url.isEmpty {
        queryItems.append(URLQueryItem(name: "url", value: String(url.prefix(2000))))
      }
      let combinedText = [sharedIsbn, sharedText]
        .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
        .filter { !$0.isEmpty }
        .joined(separator: " ")
      if !combinedText.isEmpty {
        queryItems.append(URLQueryItem(name: "text", value: String(combinedText.prefix(2000))))
      }
      if let title = sharedTitle?.trimmingCharacters(in: .whitespacesAndNewlines), !title.isEmpty {
        queryItems.append(URLQueryItem(name: "title", value: String(title.prefix(500))))
      }
      components.queryItems = queryItems
      if let targetUrl = components.url {
        self.openContainingApp(url: targetUrl)
      }
      self.finish()
    }
  }

  private func openContainingApp(url: URL) {
    var responder: UIResponder? = self
    while let current = responder {
      if let application = current as? UIApplication {
        application.open(url, options: [:], completionHandler: nil)
        return
      }
      responder = current.next
    }
  }

  private func finish() {
    extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
  }
}
