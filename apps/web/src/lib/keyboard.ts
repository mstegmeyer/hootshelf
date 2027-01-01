import { useLayoutEffect } from "react";

function measure() {
  const { style } = document.documentElement;
  const { visualViewport: seen } = window;
  // Zoomed in, the part in sight is small without a keyboard.
  const covered =
    seen && seen.scale === 1
      ? Math.round(innerHeight - seen.offsetTop - seen.height)
      : 0;
  if (seen && covered > 0) {
    style.setProperty("--keyboard", `${covered}px`);
    style.setProperty("--above-keyboard", `${Math.round(seen.height)}px`);
  } else {
    style.removeProperty("--keyboard");
    style.removeProperty("--above-keyboard");
  }
}

/**
 * For a sheet whose foot has to stay in sight while someone types on a screen:
 * browsers lay the keyboard over the page without telling it. `--keyboard` is
 * how much of the window it covers, `--above-keyboard` the height that is left;
 * neither is set without one.
 */
export function useKeyboardRoom() {
  useLayoutEffect(() => {
    const { visualViewport: seen } = window;
    measure();
    seen?.addEventListener("resize", measure);
    seen?.addEventListener("scroll", measure);
    return () => {
      seen?.removeEventListener("resize", measure);
      seen?.removeEventListener("scroll", measure);
      document.documentElement.style.removeProperty("--keyboard");
      document.documentElement.style.removeProperty("--above-keyboard");
    };
  }, []);
}
