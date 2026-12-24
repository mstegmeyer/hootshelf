import AudioToolbox
import ExpoModulesCore

/// System sounds, because the app's audio session belongs to the audiobook player: it ignores the silent switch and
/// silences other audio. A system sound does neither and leaves the session alone.
public class ScanSoundModule: Module {
  private var sounds: [String: SystemSoundID] = [:]

  public func definition() -> ModuleDefinition {
    Name("ScanSound")

    OnCreate {
      let bundle = Bundle.main.url(forResource: "ScanSound", withExtension: "bundle").flatMap(Bundle.init)
      for name in ["fits", "aside"] {
        guard let url = bundle?.url(forResource: "scan_\(name)", withExtension: "wav") else { continue }
        var sound: SystemSoundID = 0
        if AudioServicesCreateSystemSoundID(url as CFURL, &sound) == kAudioServicesNoError {
          self.sounds[name] = sound
        }
      }
    }

    Function("play") { (name: String) in
      if let sound = self.sounds[name] { AudioServicesPlaySystemSound(sound) }
    }

    OnDestroy {
      for sound in self.sounds.values { AudioServicesDisposeSystemSoundID(sound) }
    }
  }
}
