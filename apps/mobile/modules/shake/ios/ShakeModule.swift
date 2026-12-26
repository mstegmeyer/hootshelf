import CoreMotion
import ExpoModulesCore
import UIKit

private let sampleSeconds = 0.04
/// Readings per event, so that JavaScript wakes five times a second and not 25 times.
private let batch = 5

/// Only `CMMotionManager`: the other classes of Core Motion ask the person for permission.
public final class ShakeModule: Module {
  private let motion = CMMotionManager()
  private let queue = OperationQueue()
  private var samples: [Double] = []
  private var backgroundTask = UIBackgroundTaskIdentifier.invalid

  public func definition() -> ModuleDefinition {
    Name("Shake")

    Events("motion")

    OnStartObserving {
      self.queue.maxConcurrentOperationCount = 1
      self.motion.accelerometerUpdateInterval = sampleSeconds
      self.motion.startAccelerometerUpdates(to: self.queue) { [weak self] data, _ in
        guard let self, let data else { return }
        let force = data.acceleration
        self.samples += [data.timestamp * 1000, force.x, force.y, force.z]
        if self.samples.count >= batch * 4 {
          self.sendEvent("motion", ["samples": self.samples])
          self.samples = []
        }
      }
    }

    OnStopObserving {
      self.stop()
    }

    OnDestroy {
      self.stop()
    }

    // iOS suspends an app without sound within seconds; this puts it off by some 30, never by `ms`.
    Function("stayAwake") { (_: Double) in
      DispatchQueue.main.async {
        self.endBackgroundTask()
        self.backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "Shake") {
          self.endBackgroundTask()
        }
      }
    }
  }

  private func stop() {
    motion.stopAccelerometerUpdates()
    DispatchQueue.main.async {
      self.endBackgroundTask()
    }
  }

  private func endBackgroundTask() {
    guard backgroundTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(backgroundTask)
    backgroundTask = .invalid
  }
}
