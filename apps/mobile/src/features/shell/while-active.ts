import { AppState } from "react-native";

/**
 * Runs `tell` now, or once the app is back in front, for what nobody would see
 * or hear until then. Returns a function that gives up waiting.
 */
export function whenActive(tell: () => void): () => void {
  if (AppState.currentState === "active") {
    tell();
    return () => {};
  }
  const subscription = AppState.addEventListener("change", (state) => {
    if (state !== "active") return;
    subscription.remove();
    tell();
  });
  return () => subscription.remove();
}

/**
 * Runs `over` once the app was in front for `ms` altogether. `resumed` is told
 * what is left of it each time the app comes back. Returns a function that
 * ends this early.
 */
export function afterActive(
  ms: number,
  over: () => void,
  resumed: (msLeft: number) => void,
): () => void {
  let msLeft = ms;
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    since = performance.now();
    timer = setTimeout(over, msLeft);
  };
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      if (timer !== undefined) return;
      resumed(msLeft);
      run();
    } else if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      msLeft -= performance.now() - since;
    }
  });
  if (AppState.currentState === "active") run();
  return () => {
    clearTimeout(timer);
    subscription.remove();
  };
}

/**
 * Runs `end` for what cannot go on once anything comes in front of the app: a
 * finger's place changes while the app is pushed away, and a call or the app
 * switcher may never put it in the background. Returns a function that stops
 * listening.
 */
export function whenInterrupted(end: () => void): () => void {
  const subscription = AppState.addEventListener("change", (state) => {
    if (state !== "active") end();
  });
  return () => subscription.remove();
}
