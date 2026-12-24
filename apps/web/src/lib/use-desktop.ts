import { useSyncExternalStore } from "react";

const minWidth = (width: string) => {
  const media = `(min-width: ${width})`;
  return {
    subscribe: (onChange: () => void) => {
      const query = window.matchMedia(media);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    matches: () => matchMedia(media).matches,
  };
};

const desktop = minWidth("48rem");
const wide = minWidth("64rem");

/** Whether the window is at least `md` wide. */
export const useDesktop = () =>
  useSyncExternalStore(desktop.subscribe, desktop.matches);

/** Whether the window is at least `lg` wide. */
export const useWide = () => useSyncExternalStore(wide.subscribe, wide.matches);
