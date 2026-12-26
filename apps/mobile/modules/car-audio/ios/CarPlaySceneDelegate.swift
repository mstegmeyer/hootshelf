import CarPlay
import UIKit

@objc(HootshelfCarPlaySceneDelegate)
public final class HootshelfCarPlaySceneDelegate: UIResponder,
  CPTemplateApplicationSceneDelegate,
  CPNowPlayingTemplateObserver
{
  private var interfaceController: CPInterfaceController?
  private var rootTemplate: CPListTemplate?
  private weak var chaptersTemplate: CPListTemplate?

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    self.interfaceController = interfaceController

    let coordinator = CarAudioCoordinator.shared
    coordinator.ensureReactNativeStarted()
    coordinator.carPlayDelegate = self

    CPNowPlayingTemplate.shared.add(self)

    let title = coordinator.snapshot?.strings.appName ?? "Hootshelf"
    let root = CPListTemplate(title: title, sections: [])
    self.rootTemplate = root

    refreshBrowseList()
    refreshNowPlaying()

    interfaceController.setRootTemplate(root, animated: true, completion: nil)
    coordinator.emitConnected()
  }

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    CPNowPlayingTemplate.shared.remove(self)
    chaptersTemplate = nil
    rootTemplate = nil
    self.interfaceController = nil

    if CarAudioCoordinator.shared.carPlayDelegate === self {
      CarAudioCoordinator.shared.carPlayDelegate = nil
    }
  }

  // MARK: - Browse list

  func refreshBrowseList() {
    guard let rootTemplate else { return }
    let coordinator = CarAudioCoordinator.shared

    guard let snapshot = coordinator.snapshot else {
      rootTemplate.emptyViewTitleVariants = ["Hootshelf"]
      rootTemplate.emptyViewSubtitleVariants = []
      rootTemplate.updateSections([])
      return
    }

    let strings = snapshot.strings

    guard snapshot.signedIn else {
      rootTemplate.emptyViewTitleVariants = [strings.appName]
      rootTemplate.emptyViewSubtitleVariants = [strings.emptySignedOut]
      rootTemplate.updateSections([])
      return
    }

    let hasContent =
      snapshot.continueItem != nil
      || !snapshot.listening.isEmpty
      || !snapshot.downloaded.isEmpty

    guard hasContent else {
      rootTemplate.emptyViewTitleVariants = [strings.appName]
      rootTemplate.emptyViewSubtitleVariants = [strings.emptyNoDownloads]
      rootTemplate.updateSections([])
      return
    }

    var sections: [CPListSection] = []
    if let continueItem = snapshot.continueItem {
      sections.append(
        CPListSection(
          items: [makeBookItem(continueItem, playback: coordinator.playback)],
          header: strings.continueSection,
          sectionIndexTitle: nil
        )
      )
    }

    if !snapshot.listening.isEmpty {
      sections.append(
        CPListSection(
          items: snapshot.listening.map { makeBookItem($0, playback: coordinator.playback) },
          header: strings.listeningSection,
          sectionIndexTitle: nil
        )
      )
    }

    if !snapshot.downloaded.isEmpty {
      sections.append(
        CPListSection(
          items: snapshot.downloaded.map { makeBookItem($0, playback: coordinator.playback) },
          header: strings.downloadedSection,
          sectionIndexTitle: nil
        )
      )
    }

    rootTemplate.emptyViewTitleVariants = []
    rootTemplate.emptyViewSubtitleVariants = []
    rootTemplate.updateSections(sections)
  }

  private func makeBookItem(_ book: CarBook, playback: CarPlaybackState?) -> CPListItem {
    let image = CarAudioCoordinator.shared.listCoverImage(for: book.coverPath)
    let item = CPListItem(text: book.title, detailText: book.subtitle, image: image)

    if book.progress > 0 {
      item.playbackProgress = CGFloat(min(1.0, max(0.0, book.progress)))
    }
    item.isPlaying = (playback?.fileId == book.fileId && playback?.playing == true)

    item.handler = { [weak self] _, completion in
      CarAudioCoordinator.shared.emitPlayBook(
        bookId: book.bookId,
        fileId: book.fileId,
        chapterStartMs: nil
      )
      self?.showNowPlaying()
      completion()
    }

    return item
  }

  private func showNowPlaying() {
    guard let interfaceController else { return }
    let nowPlaying = CPNowPlayingTemplate.shared
    if interfaceController.topTemplate === nowPlaying {
      return
    }
    if interfaceController.templates.contains(where: { $0 === nowPlaying }) {
      interfaceController.pop(to: nowPlaying, animated: true, completion: nil)
    } else {
      interfaceController.pushTemplate(nowPlaying, animated: true, completion: nil)
    }
  }

  // MARK: - Now Playing

  func refreshNowPlaying() {
    let coordinator = CarAudioCoordinator.shared
    let nowPlaying = CPNowPlayingTemplate.shared
    let playback = coordinator.playback
    let chapters = playback?.chapters ?? []

    nowPlaying.isUpNextButtonEnabled = !chapters.isEmpty
    nowPlaying.upNextTitle = coordinator.snapshot?.strings.chapters ?? "Chapters"

    var buttons: [CPNowPlayingButton] = []
    if let playback, let backImage = UIImage(systemName: "gobackward.\(playback.skipBack)") {
      buttons.append(
        CPNowPlayingImageButton(image: backImage) { _ in
          CarAudioCoordinator.shared.emitCommand(type: "skipBackward")
        }
      )
    }
    buttons.append(
      CPNowPlayingPlaybackRateButton { _ in
        CarAudioCoordinator.shared.emitCommand(type: "setRate")
      }
    )
    if let playback, let forwardImage = UIImage(systemName: "goforward.\(playback.skipForward)") {
      buttons.append(
        CPNowPlayingImageButton(image: forwardImage) { _ in
          CarAudioCoordinator.shared.emitCommand(type: "skipForward")
        }
      )
    }
    nowPlaying.updateNowPlayingButtons(buttons)

    if let chaptersTemplate {
      chaptersTemplate.updateSections(buildChapterSections(for: playback))
    }
  }

  public func nowPlayingTemplateUpNextButtonTapped(_ nowPlayingTemplate: CPNowPlayingTemplate) {
    let coordinator = CarAudioCoordinator.shared
    guard let playback = coordinator.playback,
      !playback.chapters.isEmpty,
      let interfaceController
    else {
      return
    }

    let title = coordinator.snapshot?.strings.chapters ?? "Chapters"
    let template = CPListTemplate(title: title, sections: buildChapterSections(for: playback))
    chaptersTemplate = template
    interfaceController.pushTemplate(template, animated: true, completion: nil)
  }

  private func buildChapterSections(for playback: CarPlaybackState?) -> [CPListSection] {
    guard let playback, !playback.chapters.isEmpty else {
      return []
    }

    let items = playback.chapters.map { chapter -> CPListItem in
      let item = CPListItem(text: chapter.title, detailText: chapter.startLabel)
      item.isPlaying = (chapter.index == playback.chapterIndex)
      item.handler = { [weak self] _, completion in
        CarAudioCoordinator.shared.emitPlayBook(
          bookId: playback.bookId,
          fileId: playback.fileId,
          chapterStartMs: chapter.startMs
        )
        self?.interfaceController?.popTemplate(animated: true, completion: nil)
        completion()
      }
      return item
    }

    return [CPListSection(items: items)]
  }
}
