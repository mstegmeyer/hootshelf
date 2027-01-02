import { homeOf } from "@hootshelf/core";
import {
  keepPreviousData,
  notifyManager,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { HeldRow } from "../../components/ui/held-row";
import { ApiError, api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDrag } from "../../lib/drag";
import { useHeld, useHeldDeletions } from "../../lib/held";
import { invalidate } from "../../lib/query-keys";
import { readLatest, rememberPlace } from "../locations/latest";
import {
  DeleteLocationDialog,
  MoveBooksDialog,
} from "../locations/location-dialogs";
import { useLocationErrorMessage } from "../locations/location-error-message";
import { PlaceList } from "../locations/place-list";
import { locationsQuery } from "../locations/queries";
import type { BookSelection } from "./book-views";
import { MovePlaceDialog, NewPlaceRow, placeMenuId } from "./place-menu";
import { shelvesQuery } from "./queries";
import type { LibraryFilters } from "./search";
import {
  type PlaceTools,
  type ShelfActions,
  ShelfHeader,
  ShelfRow,
} from "./shelf";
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
  narrowed,
  onSelect,
}: {
  shelves: Shelf[];
  /** The place that is filtered for. */
  location?: string;
  selection?: BookSelection;
  /** Whether others are on their way. */
  busy: boolean;
  narrowed: boolean;
  /** Starts the selection with this book. */
  onSelect: (bookId: string) => void;
}) {
  const { t } = useTranslation("library");
  const move = useMoveCopy();
  const [moving, setMoving] = useState<Omit<Move, "to">>();
  const [focus, setFocus] = useState<ShelfActions["focus"]>();
  const { data: locations = [] } = useQuery(locationsQuery);
  const onFocused = useCallback(() => setFocus(undefined), []);
  const queryClient = useQueryClient();
  const { t: tPlaces } = useTranslation(["locations", "places"]);
  const placeError = useLocationErrorMessage();
  const held = useHeld();
  const deletions = useHeldDeletions();
  /** Unfiltered: a move takes all that stands in a place. */
  const { data: everything } = useQuery(shelvesQuery({}));
  const standing = (placeId: string) =>
    everything
      ? withoutHeld(everything, held.has).copies.filter(
          ({ locationId }) => locationId === placeId,
        ).length
      : 0;
  const staying = locations.filter(({ id }) => !held.has(`place:${id}`));
  const home = homeOf(locations);
  /** The heading being filled in; `inside` is the place it was asked from. */
  const [draft, setDraft] = useState<{ n: number; inside?: string }>();
  const drafts = useRef(0);
  const addButton = useRef<HTMLButtonElement>(null);
  const [focusPlace, setFocusPlace] = useState<string | null>();
  const onPlaceFocused = useCallback(() => setFocusPlace(undefined), []);
  const [dialog, setDialog] = useState<{
    kind: "move" | "moveBooks" | "delete";
    id: string;
    /** The id of the menu it was chosen in. */
    menu: string;
  }>();
  const asked = locations.find(({ id }) => id === dialog?.id);

  useEffect(() => {
    if (focusPlace !== null) return;
    if (document.activeElement === document.body) addButton.current?.focus();
    setFocusPlace(undefined);
  }, [focusPlace]);

  const addPlace = (inside?: string) => {
    drafts.current += 1;
    setDraft({ n: drafts.current, inside });
  };

  /**
   * For a place that leaves the page with the focus: to it where it still
   * shows, else to the page's heading, and nothing is left waiting.
   */
  const focusShelf = async (placeId: string | null) => {
    // Until the page shows what was just fetched.
    await new Promise<void>((resolve) => notifyManager.schedule(resolve));
    const places = queryClient.getQueryData(locationsQuery.queryKey) ?? [];
    const isShown =
      placeId === null ? !narrowed : showsPlace(places, location, placeId);
    if (isShown) setFocusPlace(placeId);
    else if (document.activeElement === document.body) {
      document.querySelector<HTMLElement>("main h1")?.focus();
    }
  };

  const ask = (kind: "move" | "delete", id: string) =>
    setDialog({ kind, id, menu: placeMenuId(id) });

  /** An empty place goes with "Undo", one that holds something asks. */
  const remove = (id: string) => {
    const place = locations.find((other) => other.id === id);
    if (!place) return;
    const { name, bookCount } = place;
    // A place inside that is on its way out goes first, and does not count.
    for (const inside of locations) {
      if (inside.parentId === id && held.has(`place:${inside.id}`)) {
        void deletions.send(`place:${inside.id}`);
      }
    }
    if (bookCount > 0 || staying.some((other) => other.parentId === id)) {
      ask("delete", id);
      return;
    }
    held.hold({
      keys: [`place:${id}`],
      name,
      send: (init) =>
        unwrap(
          api.locations[":id"].$delete({ param: { id }, query: {} }, { init }),
        ),
      refresh: () => invalidate(queryClient, "locations"),
      errorMessage: (error) =>
        error instanceof ApiError && error.code === "location_not_empty"
          ? tPlaces("places:notEmpty")
          : placeError(error),
    });
  };

  const tools: PlaceTools = {
    narrowed,
    focus: focusPlace,
    onFocused: onPlaceFocused,
    addInside: addPlace,
    move: (id) => ask("move", id),
    standing,
    moveBooks: (id, menu) => setDialog({ kind: "moveBooks", id, menu }),
    remove,
  };

  const newPlace = draft && (
    <NewPlaceRow
      key={draft.n}
      // With a home, the top is its rooms: no second place comes on top.
      parentId={draft.inside ?? home?.id ?? null}
      onDone={(hadFocus, id) => {
        // Another heading may have been asked for meanwhile.
        setDraft((now) => (now?.n === draft.n ? undefined : now));
        if (!hadFocus) return;
        if (id) setFocusPlace(id);
        else if (draft.inside) {
          document.getElementById(placeMenuId(draft.inside))?.focus();
        } else addButton.current?.focus();
      }}
    />
  );

  const dialogProps = asked && {
    node: asked,
    onClose: () => setDialog(undefined),
    returnFocus: () => document.getElementById(dialog?.menu ?? ""),
  };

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
      {(offersNoPlace ? [...shelves, noPlaceShelf] : shelves).flatMap(
        (shelf) => {
          const place = shelf.kind === "loose" ? null : shelf.place;
          // A place keeps its key when it turns into a heading, or back.
          const key = place?.id ?? `${shelf.kind}:${shelf.place?.id ?? ""}`;
          const isHeading = shelf.kind === "heading";
          const line = isHeading ? (
            <ShelfHeader
              key={key}
              shelf={shelf}
              tools={tools}
              className="w-full border-border border-b pb-2"
              titleClassName="font-semibold font-serif text-2xl leading-8"
            />
          ) : (
            <ShelfRow
              key={key}
              shelf={shelf}
              selection={selection}
              actions={actions}
              tools={tools}
            />
          );
          const className = cn(
            "flex max-w-full flex-col",
            isHeading
              ? "-mb-4 basis-full"
              : "min-w-[min(100%,330px)] flex-[1_1_auto]",
            // On a line of its own, it moves no shelf from under the pointer.
            shelf === noPlaceShelf && "basis-full",
          );
          const row = place ? (
            <HeldRow
              key={key}
              as="div"
              held={`place:${place.id}`}
              label={tPlaces("deleted", { name: place.name })}
              className={className}
              slimClassName="border-border border-b pb-2"
            >
              {line}
            </HeldRow>
          ) : (
            <div key={key} className={className}>
              {line}
            </div>
          );
          return place && draft?.inside === place.id ? [row, newPlace] : [row];
        },
      )}
      {draft && !draft.inside && newPlace}
      {!narrowed && (
        <div className="basis-full">
          <Button
            ref={addButton}
            variant="secondary"
            onClick={() => addPlace()}
          >
            <Plus aria-hidden size={18} />
            {t("shelves.addPlace")}
          </Button>
        </div>
      )}
      {dialogProps && dialog?.kind === "move" && (
        <MovePlaceDialog
          place={dialogProps.node}
          locations={staying}
          onClose={dialogProps.onClose}
          onMoved={() => focusShelf(dialogProps.node.id)}
          returnFocus={dialogProps.returnFocus}
        />
      )}
      {dialogProps && dialog?.kind === "moveBooks" && (
        <MoveBooksDialog
          {...dialogProps}
          hasChildren={staying.some((l) => l.parentId === dialog.id)}
          onMoved={() => invalidate(queryClient, "locations")}
        />
      )}
      {dialogProps && dialog?.kind === "delete" && (
        <DeleteLocationDialog
          {...dialogProps}
          childCount={staying.filter((l) => l.parentId === dialog.id).length}
          onDeleted={async (movedTo) => {
            await invalidate(queryClient, "locations");
            // The home has no name to take the focus.
            await focusShelf(movedTo === home?.id ? null : movedTo);
          }}
        />
      )}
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
  const held = useHeld();
  const places = locations.filter(({ id }) => !held.has(`place:${id}`));
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent title={t("shelves.moveTo")}>
        <PlaceList
          inline
          label={t("shelves.moveTo")}
          places={places}
          chosen={from ?? ""}
          none={{ label: t("shelves.withoutPlace") }}
          latest={readLatest()}
          onChoose={(id) => onChoose(id || null)}
        />
      </DialogContent>
    </Dialog>
  );
}
