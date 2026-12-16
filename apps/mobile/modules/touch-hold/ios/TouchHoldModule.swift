import ExpoModulesCore
import UIKit

public class TouchHoldModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TouchHold")

    View(TouchHoldView.self) {}
  }
}

/// Keeps a touch that lands on it: a sheet's swipe to dismiss, or a scroll view around it, would otherwise take the
/// touch over as soon as the finger moves down, and React Native then cancels the drag inside.
public final class TouchHoldView: ExpoView, UIGestureRecognizerDelegate {
  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    // Begins as the finger lands and does nothing but be first. It leaves the touches to React Native, whose touch
    // handler sits above this view and so is not prevented by it.
    let hold = UILongPressGestureRecognizer(target: nil, action: nil)
    hold.minimumPressDuration = 0
    hold.cancelsTouchesInView = false
    hold.delaysTouchesEnded = false
    hold.delegate = self
    addGestureRecognizer(hold)
  }

  public func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
  ) -> Bool {
    // The pans around this view wait for the hold to fail, which it does not while the finger is down.
    guard other is UIPanGestureRecognizer, let view = other.view else { return false }
    return !view.isDescendant(of: self)
  }
}
