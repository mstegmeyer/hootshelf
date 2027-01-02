import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { BookSelection } from "./book-views";
import type { LibraryItem } from "./queries";
import { type Selection, selectedShown, toggled, withAll } from "./selection";

const nothing: Selection = new Set();

/** The library's selection mode over the books shown. */
export function useLibrarySelection(items: LibraryItem[]) {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState(nothing);
  const end = useCallback(() => {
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
        onToggle: (id) => setSelected((current) => toggled(current, id)),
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
    /** The selected books shown, as `bookIds`. */
    books: items.filter((item) => selected.has(item.id)),
    toggleActive: () => (active ? end() : setActive(true)),
    selectAll: () =>
      setSelected((current) =>
        withAll(
          current,
          items.map((item) => item.id),
        ),
      ),
    end,
  };
}
