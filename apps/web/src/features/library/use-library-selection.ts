import { useCallback, useState } from "react";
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
