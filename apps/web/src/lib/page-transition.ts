/**
 * How the pages change, as the types of a view transition, or false to swap
 * them at once: a new filter stays on its page, and after a swipe back the
 * browser has moved the pages itself.
 */
export const transitionTypes = (
  { pathChanged }: { pathChanged: boolean },
  shownByBrowser: boolean,
): string[] | false => (pathChanged && !shownByBrowser ? ["page"] : false);

/** The returned function says once whether the browser has just moved the pages. */
export function watchBrowserTransitions() {
  let shown = false;
  window.addEventListener("popstate", ({ hasUAVisualTransition }) => {
    shown = hasUAVisualTransition;
  });
  return () => {
    const wasShown = shown;
    shown = false;
    return wasShown;
  };
}

/**
 * A change of page that the next one interrupts ends in an `AbortError`, which
 * the router leaves unhandled. It is no error, and is kept out of the console
 * here because not every browser tells which transition is running.
 */
export function allowInterruptions() {
  window.addEventListener("unhandledrejection", (event) => {
    const { reason } = event;
    if (reason instanceof DOMException && reason.name === "AbortError")
      event.preventDefault();
  });
}

const root = () => document.documentElement;

/** Right before the router starts the view transition. */
export function pageDeparts() {
  root().removeAttribute("data-arrived");
}

/**
 * When the new page is there and scrolled to its place. The browser takes no
 * picture of it, since a picture takes no click: the old page fades away over
 * the new one, but not over the bars, below which the pages go on.
 */
export function pageArrives() {
  const tops = [...document.querySelectorAll("[data-bar]")]
    .map((bar) => bar.getBoundingClientRect())
    .filter(({ height }) => height > 0)
    .map(({ top }) => top);
  const bars = innerHeight - Math.min(innerHeight, ...tops);
  root().style.setProperty("--bars", `${bars}px`);
  root().setAttribute("data-arrived", "");
}
