import { useEffect } from "react";

let pressed: { control: Element; at: number } | undefined;

/** What opens this long after a press was not opened by it. */
const countsForMs = 1000;

/** The button of the menu or list the element is in, which closes on a press. */
function openerOf(element: Element) {
  const popup = element.closest(
    "[data-radix-popper-content-wrapper]",
  )?.firstElementChild;
  return popup && document.querySelector(`[aria-controls="${popup.id}"]`);
}

function middleOf(element: Element | null) {
  if (!element || element === document.body) return null;
  const { left, top, width, height } = element.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const isOnScreen =
    width > 0 && x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight;
  return isOnScreen ? { x, y } : null;
}

/** Remembers the control that was pressed, for the window it may open. */
export function rememberPressed(element: Element) {
  const control =
    openerOf(element) ??
    element.closest("a, button, input, label, select, summary");
  pressed = control ? { control, at: performance.now() } : undefined;
}

/** What was just pressed, or null when what opens now has opened by itself. */
export function pressedControl(): Element | null {
  if (!pressed || performance.now() - pressed.at >= countsForMs) return null;
  return pressed.control;
}

/**
 * Where a window that opens now grows from: the middle of what was just
 * pressed, or of the focused element when that is not on the screen. Null when
 * nothing was pressed, so that the window has opened by itself.
 */
export function pressedPoint(): { x: number; y: number } | null {
  const control = pressedControl();
  return control && (middleOf(control) ?? middleOf(document.activeElement));
}

/** One click listener for every page, for the windows that open. */
export function useRememberPressed() {
  useEffect(() => {
    const onClick = ({ target, detail }: MouseEvent) => {
      const focused = document.activeElement;
      // Made with a key: Enter in a field, for one, clicks the form's button.
      const isByKey = detail === 0 && focused && focused !== document.body;
      const element = isByKey ? focused : target;
      if (element instanceof Element) rememberPressed(element);
    };
    // Capturing, to come before the handler that opens the window.
    document.addEventListener("click", onClick, { capture: true });
    return () =>
      document.removeEventListener("click", onClick, { capture: true });
  }, []);
}
