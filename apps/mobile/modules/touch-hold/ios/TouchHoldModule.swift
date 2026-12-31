import ExpoModulesCore
import UIKit
import UIKit.UIGestureRecognizerSubclass

public class TouchHoldModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TouchHold")

    View(TouchHoldView.self) {
      Prop("sideways") { (view: TouchHoldView, sideways: Bool?) in view.isSideways = sideways ?? false }
    }
  }
}

/// Keeps a touch that lands on it: a sheet's swipe to dismiss, or a scroll view around it, would otherwise take the
/// touch over as soon as the finger moves down, and React Native then cancels the drag inside.
public final class TouchHoldView: ExpoView, UIGestureRecognizerDelegate {
  /// Lets go of a finger that moves up or down, so that what is around still scrolls.
  var isSideways = false {
    didSet {
      hold.isEnabled = !isSideways
      sidewaysHold.isEnabled = isSideways
    }
  }

  private let hold = UILongPressGestureRecognizer(target: nil, action: nil)
  private let sidewaysHold = SidewaysGestureRecognizer(target: nil, action: nil)

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    // Begins as the finger lands and does nothing but be first. It leaves the touches to React Native, whose touch
    // handler sits above this view and so is not prevented by it.
    hold.minimumPressDuration = 0
    sidewaysHold.isEnabled = false
    for recognizer in [hold, sidewaysHold] {
      recognizer.cancelsTouchesInView = false
      recognizer.delaysTouchesEnded = false
      recognizer.delegate = self
      addGestureRecognizer(recognizer)
    }
  }

  public func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
  ) -> Bool {
    // The pans around this view wait for the hold to fail, which it does not while the finger is down, or only once it
    // moves up or down.
    guard other is UIPanGestureRecognizer, let view = other.view else { return false }
    return !view.isDescendant(of: self)
  }
}

/// Begins once a finger has moved sideways and fails once it has moved up or down, or lifts before either.
private final class SidewaysGestureRecognizer: UIGestureRecognizer {
  /// The same as in `page-drag.ts`, so that the drag in JavaScript begins with the same movement.
  private static let distance: CGFloat = 7

  private var finger: UITouch?
  private var start = CGPoint.zero

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    guard finger == nil, let touch = touches.first else { return }
    finger = touch
    start = touch.location(in: nil)
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let finger, touches.contains(finger) else { return }
    guard state == .possible else {
      state = .changed
      return
    }
    let now = finger.location(in: nil)
    let across = abs(now.x - start.x)
    let along = abs(now.y - start.y)
    if across >= Self.distance, across > along {
      state = .began
    } else if along >= Self.distance {
      state = .failed
    }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let finger, touches.contains(finger) else { return }
    state = state == .possible ? .failed : .ended
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let finger, touches.contains(finger) else { return }
    state = state == .possible ? .failed : .cancelled
  }

  override func reset() {
    finger = nil
  }
}
