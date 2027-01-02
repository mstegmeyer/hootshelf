import { useEffect, useSyncExternalStore } from "react";

let wanting = 0;
const listeners = new Set<() => void>();

function count(by: 1 | -1) {
  const was = isStatusBarLight();
  wanting += by;
  if (was === isStatusBarLight()) return;
  for (const listener of listeners) listener();
}

export const isStatusBarLight = () => wanting > 0;

/** Asks for white text in the status bar; returns what takes that back. */
export function wantLight() {
  count(1);
  return () => count(-1);
}

/**
 * White text in the status bar while `wanted`, for a page in the tabs with a
 * dark head. iOS asks the page around the tabs, never one inside of them.
 * Counted, as the page left behind may let go after the next one has asked.
 */
export function useLightStatusBar(wanted: boolean) {
  useEffect(() => (wanted ? wantLight() : undefined), [wanted]);
}

export const useIsStatusBarLight = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, isStatusBarLight);
