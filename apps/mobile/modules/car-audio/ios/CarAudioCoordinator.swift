import CarPlay
import Expo
import Foundation
import MediaPlayer
import React
import UIKit

final class CarAudioCoordinator {
  static let shared = CarAudioCoordinator()

  private static let supportedPlaybackRates: [NSNumber] = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0]

  private(set) var snapshot: CarLibrarySnapshot?
  private(set) var playback: CarPlaybackState?

  weak var module: CarAudioModule?
  weak var carPlayDelegate: HootshelfCarPlaySceneDelegate?

  private let coverCache = NSCache<NSString, UIImage>()
  private let listCoverCache = NSCache<NSString, UIImage>()

  private var pendingConnectEvent = false
  private var pendingPlayBook: [String: Any]?
  private var registeredTargets: [(command: MPRemoteCommand, target: Any)] = []

  private lazy var placeholderListImage: UIImage = {
    let targetSize = Self.listArtworkSize()
    let renderer = UIGraphicsImageRenderer(size: targetSize)
    let image = renderer.image { context in
      let rect = CGRect(origin: .zero, size: targetSize)
      UIColor.clear.setFill()
      context.fill(rect)

      let config = UIImage.SymbolConfiguration(
        pointSize: min(targetSize.width, targetSize.height) * 0.56,
        weight: .medium
      )
      if let symbol = UIImage(systemName: "book.closed.fill", withConfiguration: config)?
        .withTintColor(.secondaryLabel, renderingMode: .alwaysOriginal)
      {
        let symbolSize = symbol.size
        let origin = CGPoint(
          x: (targetSize.width - symbolSize.width) / 2.0,
          y: (targetSize.height - symbolSize.height) / 2.0
        )
        symbol.draw(at: origin)
      }
    }
    return image.withRenderingMode(.alwaysTemplate)
  }()

  private init() {
    coverCache.countLimit = 32
    listCoverCache.countLimit = 64
  }

  // MARK: - Module lifecycle

  func attachModule(_ module: CarAudioModule) {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.module = module

      if self.pendingConnectEvent {
        self.pendingConnectEvent = false
        module.sendEvent("connected", [:])
      }

      if let payload = self.pendingPlayBook {
        self.pendingPlayBook = nil
        module.sendEvent("playBook", payload)
      }
    }
  }

  func detachModule(_ module: CarAudioModule) {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.module === module else { return }
      self.module = nil
    }
  }

  // MARK: - Headless React Native boot

  @MainActor
  func ensureReactNativeStarted() {
    guard let provider = UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider,
      let factory = provider.reactNativeFactory
    else {
      return
    }

    // `RCTRootViewFactory.initializeReactHost` is annotated NS_ASSUME_NONNULL,
    // while `devMenuConfiguration` (and `RCTDevMenuConfiguration.default()`) is
    // nil in Release builds. Call through ObjC IMP like `RCTReactNativeFactory.mm`
    // does so passing `nil` does not hit a Swift nonnull-bridging trap.
    let selector = NSSelectorFromString(
      "initializeReactHostWithLaunchOptions:bundleConfiguration:devMenuConfiguration:"
    )
    let rootViewFactory = factory.rootViewFactory
    guard rootViewFactory.responds(to: selector),
      let imp = rootViewFactory.method(for: selector)
    else {
      return
    }
    typealias InitFn = @convention(c) (
      AnyObject,
      Selector,
      NSDictionary?,
      RCTBundleConfiguration,
      RCTDevMenuConfiguration?
    ) -> Void
    let initialize = unsafeBitCast(imp, to: InitFn.self)
    initialize(
      rootViewFactory,
      selector,
      nil,
      factory.bundleConfiguration,
      factory.devMenuConfiguration
    )
  }

  // MARK: - State updates from JS

  func updateLibrarySnapshot(json: String) {
    guard let data = json.data(using: .utf8) else { return }
    let decoded: CarLibrarySnapshot
    do {
      decoded = try JSONDecoder().decode(CarLibrarySnapshot.self, from: data)
    } catch {
      return
    }

    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.snapshot = decoded
      self.carPlayDelegate?.refreshBrowseList()
      self.carPlayDelegate?.refreshNowPlaying()
    }
  }

  func updatePlaybackState(json: String?) {
    let decoded: CarPlaybackState?
    if let json, let data = json.data(using: .utf8) {
      do {
        decoded = try JSONDecoder().decode(CarPlaybackState.self, from: data)
      } catch {
        return
      }
    } else {
      decoded = nil
    }

    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.updatePlayback(decoded)
    }
  }

  @MainActor
  func updatePlayback(_ state: CarPlaybackState?) {
    playback = state

    guard let state else {
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      disableAndUnregisterRemoteCommands()
      carPlayDelegate?.refreshNowPlaying()
      carPlayDelegate?.refreshBrowseList()
      return
    }

    var info: [String: Any] = [
      MPMediaItemPropertyTitle: state.chapterTitle,
      MPMediaItemPropertyAlbumTitle: state.bookTitle,
      MPMediaItemPropertyArtist: state.authors,
      MPMediaItemPropertyPlaybackDuration: max(0, state.chapterDurationMs / 1000.0),
      MPNowPlayingInfoPropertyElapsedPlaybackTime: max(0, state.chapterElapsedMs / 1000.0),
      MPNowPlayingInfoPropertyPlaybackRate: state.playing && !state.waiting ? state.rate : 0.0,
      MPNowPlayingInfoPropertyDefaultPlaybackRate: state.rate,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
    ]

    if let image = coverImage(for: state.coverPath) {
      info[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    }

    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    configureRemoteCommands(for: state)
    carPlayDelegate?.refreshNowPlaying()
    carPlayDelegate?.refreshBrowseList()
  }

  // MARK: - Events to JS

  @MainActor
  func emitConnected() {
    if let module {
      module.sendEvent("connected", [:])
    } else {
      pendingConnectEvent = true
    }
  }

  @MainActor
  func emitPlayBook(bookId: String, fileId: String, chapterStartMs: Double?) {
    var payload: [String: Any] = [
      "bookId": bookId,
      "fileId": fileId,
    ]
    if let chapterStartMs {
      payload["chapterStartMs"] = chapterStartMs
    }

    if let module {
      module.sendEvent("playBook", payload)
    } else {
      pendingPlayBook = payload
    }
  }

  @MainActor
  func emitCommand(type: String, positionMs: Double? = nil, rate: Double? = nil) {
    var payload: [String: Any] = ["type": type]
    if let positionMs {
      payload["positionMs"] = positionMs
    }
    if let rate {
      payload["rate"] = rate
    }
    module?.sendEvent("command", payload)
  }

  // MARK: - Artwork

  func coverImage(for coverPath: String?) -> UIImage? {
    guard let coverPath, !coverPath.isEmpty else { return nil }

    let key = coverPath as NSString
    if let cached = coverCache.object(forKey: key) {
      return cached
    }

    guard let url = Self.fileURL(from: coverPath),
      let data = try? Data(contentsOf: url),
      let image = UIImage(data: data)
    else {
      return nil
    }

    coverCache.setObject(image, forKey: key)
    return image
  }

  func listCoverImage(for coverPath: String?) -> UIImage {
    guard let coverPath, !coverPath.isEmpty else {
      return placeholderListImage
    }

    let key = coverPath as NSString
    if let cached = listCoverCache.object(forKey: key) {
      return cached
    }

    guard let source = coverImage(for: coverPath) else {
      return placeholderListImage
    }

    let resized = Self.aspectFill(image: source, to: Self.listArtworkSize())
    listCoverCache.setObject(resized, forKey: key)
    return resized
  }

  private static func fileURL(from path: String) -> URL? {
    if path.hasPrefix("file://") {
      return URL(string: path) ?? URL(fileURLWithPath: String(path.dropFirst("file://".count)))
    }
    return URL(fileURLWithPath: path)
  }

  private static func listArtworkSize() -> CGSize {
    let maxSize = CPListItem.maximumImageSize
    if maxSize.width > 0 && maxSize.height > 0 {
      return maxSize
    }
    return CGSize(width: 44, height: 44)
  }

  private static func aspectFill(image: UIImage, to targetSize: CGSize) -> UIImage {
    guard image.size.width > 0 && image.size.height > 0 else {
      return image
    }

    let widthRatio = targetSize.width / image.size.width
    let heightRatio = targetSize.height / image.size.height
    let scale = max(widthRatio, heightRatio)
    let scaledSize = CGSize(width: image.size.width * scale, height: image.size.height * scale)
    let drawRect = CGRect(
      x: (targetSize.width - scaledSize.width) / 2.0,
      y: (targetSize.height - scaledSize.height) / 2.0,
      width: scaledSize.width,
      height: scaledSize.height
    )

    let renderer = UIGraphicsImageRenderer(size: targetSize)
    return renderer.image { context in
      let bounds = CGRect(origin: .zero, size: targetSize)
      UIBezierPath(roundedRect: bounds, cornerRadius: 4).addClip()
      image.draw(in: drawRect)
      _ = context
    }
  }

  // MARK: - MPRemoteCommandCenter

  private func configureRemoteCommands(for state: CarPlaybackState) {
    registerRemoteCommandsIfNeeded()

    let center = MPRemoteCommandCenter.shared()
    center.playCommand.isEnabled = true
    center.pauseCommand.isEnabled = true
    center.togglePlayPauseCommand.isEnabled = true
    center.changePlaybackPositionCommand.isEnabled = true
    center.changePlaybackRateCommand.supportedPlaybackRates = Self.supportedPlaybackRates
    center.changePlaybackRateCommand.isEnabled = true
    center.skipBackwardCommand.preferredIntervals = [15]
    center.skipForwardCommand.preferredIntervals = [30]

    // Lock screen flanking slots show chapter arrows when the book has multiple
    // chapters; CarPlay Now Playing keeps -15s/+30s in its custom button row.
    let hasMultipleChapters = state.chapterCount > 1
    center.previousTrackCommand.isEnabled = hasMultipleChapters && state.canPreviousChapter
    center.nextTrackCommand.isEnabled = hasMultipleChapters && state.canNextChapter
    center.skipBackwardCommand.isEnabled = !hasMultipleChapters
    center.skipForwardCommand.isEnabled = !hasMultipleChapters
  }

  private func registerRemoteCommandsIfNeeded() {
    guard registeredTargets.isEmpty else { return }

    let center = MPRemoteCommandCenter.shared()
    center.skipBackwardCommand.preferredIntervals = [15]
    center.skipForwardCommand.preferredIntervals = [30]
    center.changePlaybackRateCommand.supportedPlaybackRates = Self.supportedPlaybackRates

    addTarget(to: center.playCommand) { [weak self] _ in
      self?.dispatchCommand(type: "play")
      return .success
    }

    addTarget(to: center.pauseCommand) { [weak self] _ in
      self?.dispatchCommand(type: "pause")
      return .success
    }

    addTarget(to: center.togglePlayPauseCommand) { [weak self] _ in
      self?.dispatchCommand(type: "togglePlayPause")
      return .success
    }

    addTarget(to: center.changePlaybackPositionCommand) { [weak self] event in
      guard let positionEvent = event as? MPChangePlaybackPositionCommandEvent else {
        return .commandFailed
      }
      self?.dispatchCommand(type: "seek", positionMs: positionEvent.positionTime * 1000.0)
      return .success
    }

    addTarget(to: center.skipBackwardCommand) { [weak self] _ in
      self?.dispatchCommand(type: "skipBackward")
      return .success
    }

    addTarget(to: center.skipForwardCommand) { [weak self] _ in
      self?.dispatchCommand(type: "skipForward")
      return .success
    }

    addTarget(to: center.previousTrackCommand) { [weak self] _ in
      self?.dispatchCommand(type: "previousChapter")
      return .success
    }

    addTarget(to: center.nextTrackCommand) { [weak self] _ in
      self?.dispatchCommand(type: "nextChapter")
      return .success
    }

    addTarget(to: center.changePlaybackRateCommand) { [weak self] event in
      guard let rateEvent = event as? MPChangePlaybackRateCommandEvent else {
        return .commandFailed
      }
      self?.dispatchCommand(type: "setRate", rate: Double(rateEvent.playbackRate))
      return .success
    }
  }

  private func addTarget(
    to command: MPRemoteCommand,
    handler: @escaping (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus
  ) {
    let token = command.addTarget(handler: handler)
    registeredTargets.append((command: command, target: token))
  }

  private func disableAndUnregisterRemoteCommands() {
    let center = MPRemoteCommandCenter.shared()
    center.playCommand.isEnabled = false
    center.pauseCommand.isEnabled = false
    center.togglePlayPauseCommand.isEnabled = false
    center.changePlaybackPositionCommand.isEnabled = false
    center.skipBackwardCommand.isEnabled = false
    center.skipForwardCommand.isEnabled = false
    center.previousTrackCommand.isEnabled = false
    center.nextTrackCommand.isEnabled = false
    center.changePlaybackRateCommand.isEnabled = false

    for entry in registeredTargets {
      entry.command.removeTarget(entry.target)
    }
    registeredTargets.removeAll()
  }

  private func dispatchCommand(type: String, positionMs: Double? = nil, rate: Double? = nil) {
    DispatchQueue.main.async { [weak self] in
      MainActor.assumeIsolated {
        self?.emitCommand(type: type, positionMs: positionMs, rate: rate)
      }
    }
  }
}
