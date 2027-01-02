import { useSyncExternalStore } from "react";

function everySecond(tick: () => void) {
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
}

/** The whole seconds until a moment, counting down while the component is shown. */
export function useSecondsLeft(until: number) {
  // A subscription, as the React Compiler would keep a number that is only
  // worked out from the clock while rendering.
  return useSyncExternalStore(everySecond, () =>
    Math.ceil(Math.max(0, until - Date.now()) / 1000),
  );
}
