import { useEffect, useSyncExternalStore } from "react";

let isLight = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (next === isLight) return;
  isLight = next;
  for (const listener of listeners) listener();
}

/**
 * White text in the status bar while `wanted`, for a page in the tabs with a
 * dark head. iOS asks the page around the tabs, never one inside of them.
 */
export function useLightStatusBar(wanted: boolean) {
  useEffect(() => {
    set(wanted);
    return () => set(false);
  }, [wanted]);
}

export const useIsStatusBarLight = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => isLight,
  );
