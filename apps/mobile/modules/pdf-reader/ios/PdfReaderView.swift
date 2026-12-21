import ExpoModulesCore
import PDFKit
import UIKit

/// The PDF reader: a page view controller of spreads (one page, or two side by side), so pages slide sideways in both layouts.
public final class PdfReaderView: ExpoView, UIPageViewControllerDataSource, UIPageViewControllerDelegate,
  UIGestureRecognizerDelegate
{
  let onLoad = EventDispatcher()
  let onPageChange = EventDispatcher()
  let onCenterTap = EventDispatcher()
  let onError = EventDispatcher()

  var uri: URL?
  var startPage = -1
  var columns = 1
  var pageColor = UIColor.white
  var insetTop: CGFloat = 0
  var insetBottom: CGFloat = 0
  let finder = PdfSearch()

  private var document: PDFDocument?
  private var openedUri: URL?
  private var shownColumns = 1
  /// The page the person is on: a change of columns shows the spread that holds it.
  private var anchor = 0
  /// UIPageViewController loses track of its pages when it is told to turn while it turns.
  private var turning = false
  private var pendingPage: Int?
  /// Edge taps that came while a page turned: each runs when the turn before it is done.
  private var queuedTurns: [Bool] = []
  private var propsWaiting = false
  private var turnCount = 0
  private var laidOutSize = CGSize.zero
  private var shownColor = UIColor.white
  private let pages = UIPageViewController(
    transitionStyle: .scroll, navigationOrientation: .horizontal, options: [.interPageSpacing: 16])

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    pages.dataSource = self
    pages.delegate = self
    addSubview(pages.view)
    let tap = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
    tap.cancelsTouchesInView = false
    tap.delegate = self
    addGestureRecognizer(tap)
  }

  // The spreads' controllers need a parent for Look Up in the selection menu.
  public override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      pages.willMove(toParent: nil)
      pages.removeFromParent()
    } else if pages.parent == nil, let host = hostController() {
      host.addChild(pages)
      pages.didMove(toParent: host)
    }
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    pages.view.frame = bounds.inset(by: UIEdgeInsets(top: insetTop, left: 0, bottom: insetBottom, right: 0))
    if bounds.size != laidOutSize {
      laidOutSize = bounds.size
      if turning { DispatchQueue.main.async { [weak self] in self?.interruptTurn() } }
    }
  }

  func applyProps() {
    backgroundColor = pageColor
    pages.view.backgroundColor = pageColor
    setNeedsLayout()
    if uri != openedUri { open() }
    guard let document, startPage >= 0 else { return }
    guard !turning else {
      propsWaiting = true
      return
    }
    if let shown = currentSpread {
      if columns != shownColumns {
        show(spread(containing: anchor), animated: false)
      } else if pageColor != shownColor {
        // The page controller keeps the neighbours it already asked for; asking again gives them the new colour.
        show(shown.range, animated: false, notify: false)
      }
    } else {
      anchor = min(startPage, document.pageCount - 1)
      show(spread(containing: anchor), animated: false)
    }
  }

  func goToPage(_ page: Int) {
    guard let document else { return }
    guard !turning else {
      pendingPage = page
      return
    }
    anchor = min(max(page, 0), document.pageCount - 1)
    if let shown = currentSpread, shownColumns == columns, shown.range.contains(anchor) {
      pageChanged()
    } else {
      show(spread(containing: anchor), animated: false)
    }
  }

  /// A link in the PDF went to a page outside the spread.
  func linkWent(to page: Int, from sender: SpreadController) {
    guard !turning, sender === currentSpread else { return }
    anchor = page
    show(spread(containing: page), animated: false, link: true)
  }

  private func open() {
    openedUri = uri
    document = nil
    anchor = 0
    pendingPage = nil
    queuedTurns = []
    propsWaiting = false
    turning = false
    turnCount += 1
    // The page controller cannot be emptied: a bare controller replaces the old file's pages.
    pages.setViewControllers([UIViewController()], direction: .forward, animated: false)
    guard let uri else {
      finder.close()
      return
    }
    guard let opened = PDFDocument(url: uri), !opened.isLocked, opened.pageCount > 0 else {
      finder.close()
      onError()
      return
    }
    document = opened
    finder.open(uri)
    onLoad(["pageCount": opened.pageCount, "outline": outline(of: opened.outlineRoot, in: opened)])
  }

  private func outline(of item: PDFOutline?, in document: PDFDocument) -> [[String: Any]] {
    guard let item else { return [] }
    return (0..<item.numberOfChildren).compactMap { item.child(at: $0) }.map { child in
      var entry: [String: Any] = ["title": child.label ?? "", "children": outline(of: child, in: document)]
      if let page = (child.destination ?? (child.action as? PDFActionGoTo)?.destination)?.page {
        let index = document.index(for: page)
        if index != NSNotFound { entry["page"] = index }
      }
      return entry
    }
  }

  /// Two columns pair pages 2–3, 4–5, … and leave the first page alone, as `displaysAsBook` does.
  private func spread(containing page: Int) -> ClosedRange<Int> {
    let last = (document?.pageCount ?? 1) - 1
    let page = min(max(page, 0), last)
    guard columns == 2, page > 0 else { return page...page }
    let first = page % 2 == 1 ? page : page - 1
    return first...min(first + 1, last)
  }

  private var currentSpread: SpreadController? { pages.viewControllers?.first as? SpreadController }

  private func spreadController(_ range: ClosedRange<Int>) -> SpreadController? {
    guard let document else { return nil }
    return SpreadController(document: document, range: range, color: pageColor, reader: self)
  }

  private func show(
    _ range: ClosedRange<Int>, animated: Bool, forward: Bool = true, link: Bool = false, notify: Bool = true
  ) {
    guard let controller = spreadController(range) else { return }
    shownColumns = columns
    shownColor = pageColor
    turning = animated
    if animated { turnCount += 1 }
    let token = turnCount
    pages.setViewControllers([controller], direction: forward ? .forward : .reverse, animated: animated) {
      [weak self] _ in
      guard animated, let self, self.turnCount == token else { return }
      self.turnFinished(completed: true)
    }
    if animated {
      // A rotation during the animation can cancel it without calling the completion, which would leave every tap queued.
      DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
        guard let self, self.turning, self.turnCount == token else { return }
        self.interruptTurn()
      }
    }
    if !animated && notify { pageChanged(link: link) }
  }

  /// A rotation can cancel a turn halfway and leave the page controller between two spreads, with no completion: show the spread the turn was heading for.
  private func interruptTurn() {
    guard turning, document != nil else { return }
    turnCount += 1
    turning = false
    queuedTurns = []
    // The spread below is shown with the current props already.
    propsWaiting = false
    show(spread(containing: anchor), animated: false, notify: false)
    if pendingPage != nil { goToPendingPage() } else { pageChanged() }
  }

  /// A jump asked during the turn is the only arrival reported: the turn's own spread is not, and queued taps are dropped.
  private func turnFinished(completed: Bool) {
    turning = false
    turnCount += 1
    if pendingPage != nil {
      queuedTurns = []
      goToPendingPage()
    } else if completed {
      if let shown = currentSpread { anchor = shown.range.lowerBound }
      pageChanged()
    }
    applyWaitingProps()
    runQueuedTurn()
  }

  private func applyWaitingProps() {
    guard propsWaiting else { return }
    propsWaiting = false
    applyProps()
  }

  // Turning again from inside the completion leaves the page controller blank, so the next turn waits for a later run loop.
  private func runQueuedTurn() {
    guard !turning, !queuedTurns.isEmpty else { return }
    turning = true
    turnCount += 1
    let token = turnCount
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
      guard let self, self.turnCount == token else { return }
      self.turning = false
      if self.pendingPage != nil {
        self.queuedTurns = []
        self.goToPendingPage()
      }
      self.applyWaitingProps()
      // A turn at either end shows nothing, so the next queued turn goes on at once.
      while !self.queuedTurns.isEmpty {
        if self.turn(forward: self.queuedTurns.removeFirst()) { return }
      }
    }
  }

  private func goToPendingPage() {
    guard let page = pendingPage else { return }
    pendingPage = nil
    goToPage(page)
  }

  private func pageChanged(link: Bool = false) {
    guard let shown = currentSpread else { return }
    onPageChange(["first": shown.range.lowerBound, "last": shown.range.upperBound, "link": link])
  }

  /// Whether a turn was started or queued; false when there is no page that way.
  @discardableResult
  private func turn(forward: Bool) -> Bool {
    guard let document, let shown = currentSpread else { return false }
    guard !turning else {
      if queuedTurns.count < 4 { queuedTurns.append(forward) }
      return true
    }
    let page = forward ? shown.range.upperBound + 1 : shown.range.lowerBound - 1
    guard page >= 0, page < document.pageCount else { return false }
    anchor = spread(containing: page).lowerBound
    show(spread(containing: page), animated: true, forward: forward)
    return true
  }

  @objc private func tapped(_ tap: UITapGestureRecognizer) {
    guard tap.state == .ended, let shown = currentSpread else { return }
    let x = tap.location(in: self).x
    let edge = max(bounds.width * 0.3, 80)
    if shown.isZoomed || (x > edge && x < bounds.width - edge) {
      onCenterTap()
    } else {
      turn(forward: x >= bounds.width - edge)
    }
  }

  private func hostController() -> UIViewController? {
    var responder = next
    while let current = responder {
      if let controller = current as? UIViewController { return controller }
      responder = current.next
    }
    return nil
  }

  // MARK: - UIPageViewControllerDataSource, UIPageViewControllerDelegate

  public func pageViewController(
    _ pageViewController: UIPageViewController, viewControllerBefore viewController: UIViewController
  ) -> UIViewController? {
    guard let shown = viewController as? SpreadController, shown.range.lowerBound > 0 else { return nil }
    return spreadController(spread(containing: shown.range.lowerBound - 1))
  }

  public func pageViewController(
    _ pageViewController: UIPageViewController, viewControllerAfter viewController: UIViewController
  ) -> UIViewController? {
    guard let document, let shown = viewController as? SpreadController,
      shown.range.upperBound < document.pageCount - 1
    else { return nil }
    return spreadController(spread(containing: shown.range.upperBound + 1))
  }

  public func pageViewController(
    _ pageViewController: UIPageViewController, willTransitionTo pendingViewControllers: [UIViewController]
  ) {
    turning = true
    turnCount += 1
  }

  public func pageViewController(
    _ pageViewController: UIPageViewController, didFinishAnimating finished: Bool,
    previousViewControllers: [UIViewController], transitionCompleted completed: Bool
  ) {
    turnFinished(completed: completed)
  }

  // MARK: - UIGestureRecognizerDelegate

  // A tap on a link is the link's; a tap while text is selected clears the selection.
  public override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard let shown = currentSpread else { return false }
    return !shown.hasSelection && !shown.isLink(at: gestureRecognizer.location(in: shown.pdfView))
  }

  public func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    true
  }

  // PDFKit's double tap waits for this tap to fail, which it never does: taps act at once, and pinch is the only zoom.
  public func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    guard let other = otherGestureRecognizer as? UITapGestureRecognizer, let pdfView = currentSpread?.pdfView
    else { return false }
    return type(of: other) == UITapGestureRecognizer.self && other.numberOfTapsRequired == 2
      && other.view?.isDescendant(of: pdfView) == true
  }
}

/// One spread: a PDFView showing one page, or two side by side, at the size that fits.
final class SpreadController: UIViewController, PDFViewDelegate {
  let range: ClosedRange<Int>
  let pdfView = PDFView()
  private let document: PDFDocument
  private weak var reader: PdfReaderView?
  private var fittedSize = CGSize.zero
  private var fitRetries = 0
  private var pageChanges: NSObjectProtocol?
  private var scaleChanges: NSObjectProtocol?

  init(document: PDFDocument, range: ClosedRange<Int>, color: UIColor, reader: PdfReaderView) {
    self.document = document
    self.range = range
    self.reader = reader
    super.init(nibName: nil, bundle: nil)
    pdfView.backgroundColor = color
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not used")
  }

  deinit {
    if let pageChanges { NotificationCenter.default.removeObserver(pageChanges) }
    if let scaleChanges { NotificationCenter.default.removeObserver(scaleChanges) }
  }

  override func loadView() {
    view = pdfView
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    pdfView.displayMode = range.count == 2 ? .twoUp : .singlePage
    pdfView.displaysAsBook = true
    pdfView.autoScales = true
    pdfView.delegate = self
    pdfView.document = document
    if let first = document.page(at: range.lowerBound) { pdfView.go(to: first) }
    pageChanges = NotificationCenter.default.addObserver(
      forName: .PDFViewPageChanged, object: pdfView, queue: .main
    ) { [weak self] _ in self?.pageChanged() }
    scaleChanges = NotificationCenter.default.addObserver(
      forName: .PDFViewScaleChanged, object: pdfView, queue: .main
    ) { [weak self] _ in self?.centreVertically() }
  }

  // Fits the spread whenever its size changes (rotation, a new column count) and lets pinch zoom up to four times that.
  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    centreVertically()
    guard view.bounds.size != fittedSize, view.bounds.width > 0 else { return }
    pdfView.autoScales = true
    let fit = pdfView.scaleFactorForSizeToFit
    guard fit > 0 else {
      // PDFView has not laid out its first page yet.
      if fitRetries < 10 {
        fitRetries += 1
        DispatchQueue.main.async { [weak self] in self?.view.setNeedsLayout() }
      }
      return
    }
    fittedSize = view.bounds.size
    pdfView.minScaleFactor = fit
    pdfView.maxScaleFactor = fit * 4
    pdfView.scaleFactor = fit
    centreVertically()
  }

  // PDFView puts a page shorter than the screen at the top; an inset of half the free height centres it, and is zero once the content fills the screen.
  private func centreVertically() {
    guard let scroll = pdfView.subviews.lazy.compactMap({ $0 as? UIScrollView }).first else { return }
    let free = scroll.bounds.height - scroll.safeAreaInsets.top - scroll.safeAreaInsets.bottom - scroll.contentSize.height
    let inset = max(0, free / 2)
    guard scroll.contentInset.top != inset else { return }
    scroll.contentInset.top = inset
    scroll.contentInset.bottom = inset
    if inset > 0 { scroll.contentOffset.y = -inset - scroll.safeAreaInsets.top }
  }

  var isZoomed: Bool { pdfView.scaleFactor > pdfView.minScaleFactor * 1.01 }

  var hasSelection: Bool { !(pdfView.currentSelection?.string ?? "").isEmpty }

  func isLink(at point: CGPoint) -> Bool {
    guard let page = pdfView.page(for: point, nearest: false) else { return false }
    return page.annotation(at: pdfView.convert(point, to: page))?.type == "Link"
  }

  private func pageChanged() {
    guard let page = pdfView.currentPage else { return }
    let index = document.index(for: page)
    if !range.contains(index) { reader?.linkWent(to: index, from: self) }
  }

  // Look Up in the selection menu needs the controller the PDFView is in.
  func pdfViewParentViewController() -> UIViewController {
    self
  }
}
