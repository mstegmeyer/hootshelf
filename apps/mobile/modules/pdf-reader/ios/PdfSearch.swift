import Foundation
import PDFKit

/// Searches its own copy of the document on a queue of its own, so the shown copy is touched only on the main thread.
/// `findString` reads the text of every page and cannot be stopped: a new search waits for the one before it.
final class PdfSearch {
  private static let pageSize = 50
  private let queue = DispatchQueue(label: "dev.stegmeyer.hootshelf.pdf-search", qos: .userInitiated)
  // Only on `queue`.
  private var document: PDFDocument?
  private var hasText: Bool?
  // Only on the main thread, where the view's functions run.
  private var generation = 0
  private var hits: [[String: Any]] = []
  private var given = 0
  private var supported = true

  func open(_ url: URL) {
    queue.async {
      self.document = PDFDocument(url: url)
      self.hasText = nil
    }
  }

  func close() {
    cancel()
    queue.async {
      self.document = nil
      self.hasText = nil
    }
  }

  func search(_ query: String, answer: @escaping ([String: Any]) -> Void) {
    generation += 1
    let asked = generation
    hits = []
    given = 0
    queue.async {
      let found = self.find(query)
      DispatchQueue.main.async {
        // A replaced or cancelled search: its answer counts for nothing in JavaScript.
        guard asked == self.generation else { return answer(Self.nothing) }
        self.hits = found.hits
        self.supported = found.supported
        answer(self.nextPage())
      }
    }
  }

  func searchMore(answer: ([String: Any]) -> Void) {
    answer(nextPage())
  }

  func cancel() {
    generation += 1
    hits = []
    given = 0
  }

  private static var nothing: [String: Any] { ["hits": [], "more": false, "total": 0, "supported": true] }

  private func nextPage() -> [String: Any] {
    let end = min(given + Self.pageSize, hits.count)
    let page = Array(hits[given..<end])
    given = end
    return ["hits": page, "more": given < hits.count, "total": hits.count, "supported": supported]
  }

  private func find(_ query: String) -> (hits: [[String: Any]], supported: Bool) {
    guard let document else { return ([], false) }
    let selections = document.findString(query, withOptions: [.caseInsensitive, .diacriticInsensitive])
    let hits = selections.compactMap { Self.hit($0, in: document) }
    if hasText == nil {
      hasText =
        !hits.isEmpty || (0..<document.pageCount).contains { (document.page(at: $0)?.numberOfCharacters ?? 0) > 0 }
    }
    return (hits, hasText ?? false)
  }

  private static func hit(_ selection: PDFSelection, in document: PDFDocument) -> [String: Any]? {
    guard let page = selection.pages.first, let match = selection.string,
      let before = selection.copy() as? PDFSelection, let after = selection.copy() as? PDFSelection
    else { return nil }
    before.extend(atStart: 60)
    after.extend(atEnd: 120)
    return [
      "page": document.index(for: page),
      "before": flat(String((before.string ?? "").dropLast(match.count))),
      "match": flat(match),
      "after": flat(String((after.string ?? "").dropFirst(match.count))),
    ]
  }

  private static func flat(_ text: String) -> String {
    text.split(whereSeparator: \.isNewline).joined(separator: " ")
  }
}
