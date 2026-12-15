import { useSyncExternalStore } from "react";

const desktop = "(min-width: 48rem)";

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(desktop);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** Whether the window is at least `md` wide. */
export const useDesktop = () =>
  useSyncExternalStore(subscribe, () => matchMedia(desktop).matches);
