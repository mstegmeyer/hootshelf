import ExpoModulesCore

public final class CarAudioModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CarAudio")

    Events("connected", "playBook", "command")

    OnCreate {
      CarAudioCoordinator.shared.attachModule(self)
    }

    OnDestroy {
      CarAudioCoordinator.shared.detachModule(self)
    }

    Function("setLibrarySnapshot") { (json: String) in
      CarAudioCoordinator.shared.updateLibrarySnapshot(json: json)
    }

    Function("setPlaybackState") { (json: String?) in
      CarAudioCoordinator.shared.updatePlaybackState(json: json)
    }

    // Also ends while the iPhone is locked, when React Native's short timers
    // stand still with the screen.
    AsyncFunction("wait") { (ms: Double, promise: Promise) in
      DispatchQueue.main.asyncAfter(deadline: .now() + ms / 1000) {
        promise.resolve()
      }
    }
  }
}
