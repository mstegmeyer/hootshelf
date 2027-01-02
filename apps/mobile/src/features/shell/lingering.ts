import { useEffect, useState } from "react";
import { type Kept, keepPlaces } from "./lingering-places.ts";

/** How long a row that left keeps its place, so that a second tap hits nothing. */
export const lingerMs = 300;

/**
 * The items, and for a moment those that just left, so that no row takes the
 * place of one that was just pressed. `items` and `keyOf` must be stable.
 */
export function useLingering<T>(items: T[], keyOf: (item: T) => string) {
  const [state, setState] = useState(() => ({
    items,
    shown: items.map((item): Kept<T> => ({ item, gone: false })),
  }));
  if (state.items !== items) {
    setState({ items, shown: keepPlaces(state.shown, items, keyOf) });
  }
  const gone = state.shown
    .filter((kept) => kept.gone)
    .map((kept) => keyOf(kept.item))
    .join();
  useEffect(() => {
    if (!gone) return;
    const timer = setTimeout(
      () =>
        setState((last) => ({
          items: last.items,
          shown: last.shown.filter((kept) => !kept.gone),
        })),
      lingerMs,
    );
    return () => clearTimeout(timer);
  }, [gone]);
  return state.shown;
}
