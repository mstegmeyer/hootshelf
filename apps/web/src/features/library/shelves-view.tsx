import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { useDrag } from "../../lib/drag";
import { useHeldDeletions } from "../../lib/held";
import { readLatest, rememberPlace } from "../locations/latest";
import { PlaceList } from "../locations/place-list";
import { locationsQuery } from "../locations/queries";
import type { BookSelection } from "./book-views";
import { shelvesQuery } from "./queries";
import type { LibraryFilters } from "./search";
import { type ShelfActions, ShelfRow, ShelfTitle } from "./shelf";
import {
  type Shelf,
  type ShelfSpine,
  shelfBooks,
  shelvesOf,
  showsPlace,
  withoutHeld,
} from "./shelves";
import { type Move, useMoveCopy } from "./use-move-copy";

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
    return { shelves, books, location: answer.data.filters.location };
  }, [answer.data, locations.data, held]);
  return {
    shelves: shown?.shelves,
    books: shown?.books ?? [],
    /** The place filter of the shelves in sight. */
    location: shown?.location,
    isWaiting: answer.isPlaceholderData,
    error: answer.error,
    refetch: answer.refetch,
  };
}

/** Somewhere to drag a book to that is to have no place. */
const noPlaceShelf: Shelf = {
  kind: "unplaced",
  place: null,
  path: [],
  count: 0,
  spines: [],
};

export function ShelvesView({
  shelves,
  location,
  selection,
  busy,
  onSelect,
}: {
  shelves: Shelf[];
  /** The place that is filtered for. */
  location?: string;
  selection?: BookSelection;
  /** Whether others are on their way. */
  busy: boolean;
  /** Starts the selection with this book. */
  onSelect: (bookId: string) => void;
}) {
  const move = useMoveCopy();
  const [moving, setMoving] = useState<Omit<Move, "to">>();
  const [focus, setFocus] = useState<ShelfActions["focus"]>();
  const { data: locations = [] } = useQuery(locationsQuery);
  const onFocused = useCallback(() => setFocus(undefined), []);

  /** Found by its copy: an answer may have moved the others meanwhile. */
  const moveOf = (copyId: string) => {
    for (const shelf of shelves) {
      const spine = shelf.spines.find((spine) => spine.copyId === copyId);
      if (!spine) continue;
      const { id: bookId, title } = spine.book;
      return { bookId, copyId, title, from: shelf.place?.id ?? null };
    }
  };
  const drag = useDrag({
    onDrop: (copyId, target) => {
      const moved = moveOf(copyId);
      const to = target === "unplaced" ? null : target;
      if (!moved || moved.from === to) return false;
      void move({ ...moved, to });
    },
  });
  const { dragging, cancel } = drag;
  const isGone = dragging !== null && !moveOf(dragging);
  useEffect(() => {
    if (isGone) cancel();
  }, [isGone, cancel]);

  const actions: ShelfActions = {
    dragging,
    over: drag.over,
    itemProps: (copyId) => drag.itemProps(copyId, { hold: true }),
    targetProps: drag.targetProps,
    onMoveTo: ({ copyId }: ShelfSpine) => {
      if (copyId) setMoving(moveOf(copyId));
    },
    onSelect,
    focus,
    onFocused,
  };
  const offersNoPlace =
    dragging !== null && !shelves.some(({ kind }) => kind === "unplaced");

  return (
    <div
      aria-busy={busy || undefined}
      className="flex flex-wrap gap-x-11 gap-y-9"
    >
      {(offersNoPlace ? [...shelves, noPlaceShelf] : shelves).map((shelf) => {
        const key = `${shelf.kind}:${shelf.place?.id ?? ""}`;
        if (shelf.kind === "heading") {
          return <Heading key={key} shelf={shelf} />;
        }
        const row = (
          <ShelfRow
            key={key}
            shelf={shelf}
            selection={selection}
            actions={actions}
          />
        );
        // On a line of its own, it moves no shelf from under the pointer.
        return shelf === noPlaceShelf ? (
          <div key={key} className="flex basis-full">
            {row}
          </div>
        ) : (
          row
        );
      })}
      <MoveToDialog
        from={moving?.from}
        open={moving !== undefined}
        onClose={() => setMoving(undefined)}
        onChoose={(to) => {
          setMoving(undefined);
          rememberPlace(to);
          if (!moving || moving.from === to) return;
          if (showsPlace(locations, location, to)) {
            setFocus({ copyId: moving.copyId, to });
          } else {
            // It leaves the page: the focus stays with its neighbour.
            const spines =
              shelves.find((shelf) =>
                shelf.spines.some((s) => s.copyId === moving.copyId),
              )?.spines ?? [];
            const at = spines.findIndex((s) => s.copyId === moving.copyId);
            const next = (spines[at + 1] ?? spines[at - 1])?.copyId;
            if (next) {
              setFocus({ copyId: next, to: moving.from, after: moving.copyId });
            }
          }
          void move({ ...moving, to });
        }}
      />
    </div>
  );
}

function MoveToDialog({
  from,
  open,
  onClose,
  onChoose,
}: {
  from?: string | null;
  open: boolean;
  onClose: () => void;
  onChoose: (locationId: string | null) => void;
}) {
  const { t } = useTranslation("library");
  const { data: locations = [] } = useQuery(locationsQuery);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent title={t("shelves.moveTo")}>
        <PlaceList
          inline
          label={t("shelves.moveTo")}
          places={locations}
          chosen={from ?? ""}
          none={{ label: t("shelves.withoutPlace") }}
          latest={readLatest()}
          onChoose={(id) => onChoose(id || null)}
        />
      </DialogContent>
    </Dialog>
  );
}

/** A place that only holds other places. */
function Heading({ shelf }: { shelf: Shelf }) {
  return (
    <header className="-mb-4 flex basis-full items-center gap-3 border-border border-b pb-2">
      <h2 className="font-semibold font-serif text-2xl leading-8">
        <ShelfTitle shelf={shelf} />
      </h2>
      <span className="text-ink-muted tabular-nums">{shelf.count}</span>
    </header>
  );
}
