import { useCallback, useSyncExternalStore } from "react";

const noTicks = () => () => {};

/** The whole seconds until a moment, counting down while the component is shown. */
export function useSecondsLeft(until: number | null) {
  const subscribe = useCallback((tick: () => void) => {
    // More often than once a second, so that no second is shown late.
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, []);
  return useSyncExternalStore(until === null ? noTicks : subscribe, () =>
    until === null ? 0 : Math.ceil(Math.max(0, until - Date.now()) / 1000),
  );
}
