import { useCallback } from "react";

const controls = "button:not(:disabled), input, select, a[href]";

/**
 * When what had the focus in here is taken away, such as "Stop" by "Continue",
 * the first control that is there now takes it. Without this it falls to the
 * page, where Escape closes nothing.
 */
export function useKeepFocus() {
  return useCallback((box: HTMLElement | null) => {
    if (!box) return;
    let last: Element | null = null;
    const note = (event: Event) => {
      last = event.target as Element;
    };
    const observer = new MutationObserver(() => {
      if (!last || (last.isConnected && last.checkVisibility())) return;
      // The page or the dialog around this has it: anywhere else it is not ours.
      if (!document.activeElement?.contains(box)) return;
      // Not the hidden file field.
      const next = [...box.querySelectorAll<HTMLElement>(controls)].find(
        (control) => control.checkVisibility(),
      );
      if (!next) return;
      next.focus({ preventScroll: true });
      last = next;
    });
    box.addEventListener("focusin", note);
    observer.observe(box, { childList: true, subtree: true });
    return () => {
      box.removeEventListener("focusin", note);
      observer.disconnect();
    };
  }, []);
}
