import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import { useHeldDeletions } from "../../lib/held";
import { locationsQuery } from "../locations/queries";
import type { BookSelection } from "./book-views";
import { shelvesQuery } from "./queries";
import type { LibraryFilters } from "./search";
import { ShelfRow, useShelfName } from "./shelf";
import { shelfBooks, shelvesOf, withoutHeld } from "./shelves";

/** The shelves to draw and their books, without what is about to go. */
export function useShelves(filters: LibraryFilters, enabled: boolean) {
  const answer = useQuery({
    ...shelvesQuery(filters),
    placeholderData: keepPreviousData,
    enabled,
  });
  const locations = useQuery(locationsQuery);
  const { subscribe, keys } = useHeldDeletions();
  const held = useSyncExternalStore(subscribe, keys);
  const shown = useMemo(() => {
    if (!answer.data || !locations.data) return;
    const staying = withoutHeld(answer.data, (key) => held.has(key));
    const shelves = shelvesOf(staying, locations.data, answer.data.filters);
    const onShelf = new Set(
      shelves.flatMap(({ spines }) => spines.map(({ book }) => book.id)),
    );
    const books = shelfBooks(staying).filter(({ id }) => onShelf.has(id));
    return { shelves, books };
  }, [answer.data, locations.data, held]);
  return {
    shelves: shown?.shelves,
    books: shown?.books ?? [],
    isWaiting: answer.isPlaceholderData,
    error: answer.error,
    refetch: answer.refetch,
  };
}

export function ShelvesView({
  shelves,
  selection,
  busy,
}: {
  shelves: ReturnType<typeof shelvesOf>;
  selection?: BookSelection;
  /** Whether others are on their way. */
  busy: boolean;
}) {
  const nameOf = useShelfName();
  return (
    <div
      aria-busy={busy || undefined}
      className="flex flex-wrap gap-x-11 gap-y-9"
    >
      {shelves.map((shelf) => {
        const key = `${shelf.kind}:${shelf.place?.id ?? ""}`;
        return shelf.kind === "heading" ? (
          <Heading key={key} name={nameOf(shelf)} count={shelf.count} />
        ) : (
          <ShelfRow key={key} shelf={shelf} selection={selection} />
        );
      })}
    </div>
  );
}

/** A place that only holds other places. */
function Heading({ name, count }: { name: string; count: number }) {
  return (
    <header className="-mb-4 flex basis-full items-center gap-3 border-border border-b pb-2">
      <h2 className="font-semibold font-serif text-2xl leading-8">{name}</h2>
      <span className="text-ink-muted tabular-nums">{count}</span>
    </header>
  );
}
