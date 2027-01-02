import { useSyncExternalStore } from "react";

// The sheet of covers is a route of its own and cannot see the page behind it.
const scrolled = new Set<string>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** A book's page says whether it is scrolled past its cover. */
export function setPageScrolled(bookId: string, isScrolled: boolean) {
  if (isScrolled) scrolled.add(bookId);
  else scrolled.delete(bookId);
  for (const listener of listeners) listener();
}

export const usePageScrolled = (bookId: string | undefined) =>
  useSyncExternalStore(subscribe, () => scrolled.has(bookId ?? ""));
