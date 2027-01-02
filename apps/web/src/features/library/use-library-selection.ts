import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { BookSelection } from "./book-views";
import {
  ranged,
  type Selection,
  selectedShown,
  toggled,
  withAll,
} from "./selection";

const nothing: Selection = new Set();

/** The library's selection mode over the books shown. */
export function useLibrarySelection<T extends { id: string }>(items: T[]) {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState(nothing);
  /** The book pressed last, where a range with Shift starts. */
  const anchor = useRef<string>(undefined);
  const end = useCallback(() => {
    anchor.current = undefined;
    setActive(false);
    setSelected(nothing);
  }, []);
  const start = useRef<HTMLButtonElement>(null);
  const wasActive = useRef(active);
  useLayoutEffect(() => {
    const hasEnded = wasActive.current && !active;
    wasActive.current = active;
    // It was on the bar or a checkbox, which are gone.
    if (hasEnded && document.activeElement === document.body) {
      start.current?.focus({ preventScroll: true });
    }
  }, [active]);
  const selection: BookSelection | undefined = active
    ? {
        selected,
        onToggle: (id, range) => {
          const from = range ? anchor.current : undefined;
          anchor.current = id;
          const shownIds = items.map((item) => item.id);
          setSelected((current) =>
            from ? ranged(current, shownIds, from, id) : toggled(current, id),
          );
        },
      }
    : undefined;
  const bookIds = selectedShown(
    selected,
    items.map((item) => item.id),
  );
  return {
    /** For the button that starts it, which gets the focus at the end. */
    start,
    active,
    selection,
    bookIds,
    /** How many books "All shown" takes. */
    shown: items.length,
    toggleActive: () => (active ? end() : setActive(true)),
    selectAll: () =>
      setSelected((current) =>
        withAll(
          current,
          items.map((item) => item.id),
        ),
      ),
    /** Starts the selection mode with these books in it, or adds them to it. */
    choose: (ids: string[]) => {
      setActive(true);
      setSelected((current) => withAll(current, ids));
    },
    end,
  };
}
