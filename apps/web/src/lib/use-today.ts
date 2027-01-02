import { todayIso } from "@hootshelf/core";
import { useSyncExternalStore } from "react";

const subscribe = (onChange: () => void) => {
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("focus", onChange);
  return () => {
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("focus", onChange);
  };
};

/**
 * Today in the browser's calendar. A page that was left open over midnight has
 * the new day when somebody looks at it again.
 */
export const useToday = () => useSyncExternalStore(subscribe, todayIso);
