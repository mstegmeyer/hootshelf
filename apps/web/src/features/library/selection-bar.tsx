import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Tag, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDock } from "../../components/shell/dock";
import { Button } from "../../components/ui/button";
import { PickerPopup } from "../../components/ui/picker";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useHeld } from "../../lib/held";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { useHoldBooks } from "../books/hold-removal";
import { needsQuestion, type Removable } from "../books/removal";
import { RemoveBooksDialog } from "../books/remove-books-dialog";
import { GenreList } from "../genres/genre-list";
import { genresQuery, useGenreName } from "../genres/queries";
import { readLatest, rememberPlace } from "../locations/latest";
import { useCreatePlace } from "../locations/new-place";
import { PlaceList } from "../locations/place-list";
import { locationsQuery } from "../locations/queries";
import { chunked, inParts, moveOutcome } from "./selection";
import { useOfferUndo } from "./take-back";

type Lists = "move" | "genre" | "remove" | null;
type Place = { id: string; name: string };

/**
 * The bar at the bottom of the library in selection mode: the count, "Move",
 * "Genre", "Remove" and all that are shown. It sits above the menu and the
 * player bar; Escape leaves selection mode as "Done" does.
 */
export function SelectionBar({
  bookIds,
  books,
  lent,
  shown,
  from,
  blocked,
  onSelectAll,
  onDone,
}: {
  /** The selected books shown. */
  bookIds: string[];
  /** The same books, for what removing them takes along. */
  books: Removable[];
  /** Of the books shown, those that are lent out: they stay. */
  lent: ReadonlySet<string>;
  /** How many books are shown. */
  shown: number;
  /** The location filter: only the copies there or inside move. */
  from?: Place;
  /** While the books shown are still those of the filter before. */
  blocked: boolean;
  onSelectAll: () => void;
  /** Leaves selection mode. */
  onDone: () => void;
}) {
  const { t } = useTranslation("library");
  const bar = useDock("bar");
  const toast = useToast();
  const holdBooks = useHoldBooks();
  const [list, setList] = useState<Lists>(null);
  const selected = { bookIds, books, from };
  /** What an open list is about, even if Back changes the filter behind it. */
  const [opened, setOpened] = useState(selected);
  const staying = books.filter((book) => lent.has(book.id)).length;
  const going = books.filter((book) => !lent.has(book.id));
  const lentNote =
    staying > 0 ? t("selection.lentStays", { count: staying }) : undefined;
  const move = useMove();
  const changeGenre = useChangeGenre();

  useEffect(() => {
    if (list) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onDone();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [list, onDone]);

  const none = bookIds.length === 0;
  const chooseFirst = () => toast({ message: t("selection.chooseFirst") });
  const open = (which: Lists) => {
    if (which && none) {
      chooseFirst();
      return;
    }
    setOpened(selected);
    setList(which);
  };
  const openChange = (which: Lists) => (next: boolean) =>
    open(next ? which : null);

  const remove = () => {
    if (none) chooseFirst();
    else if (going.length === 0) toast({ message: lentNote ?? "" });
    else if (needsQuestion(going)) open("remove");
    else {
      holdBooks(going, lentNote);
      onDone();
    }
  };

  return (
    <>
      <section
        ref={bar}
        aria-label={t("selection.bar")}
        className="width-before-scroll-bar fixed inset-x-0 bottom-[calc(var(--dock)+8px)] z-30 px-2.5 md:right-(--sheet-right) md:left-(--sheet-left) print:hidden"
      >
        <div className="mx-auto flex w-fit max-w-full animate-toast-in flex-wrap items-center justify-center gap-1 rounded-3xl bg-surface p-2 shadow-float forced-colors:border">
          <p
            aria-live="polite"
            className="whitespace-nowrap px-3 font-semibold text-sm tabular-nums leading-5"
          >
            {t("selection.count", { count: bookIds.length })}
          </p>
          <MovePicker
            from={opened.from}
            open={list === "move"}
            onOpenChange={openChange("move")}
            pending={move.isPending}
            blocked={blocked}
            onChoose={(to) => {
              setList(null);
              move.mutate({
                bookIds: opened.bookIds,
                from: opened.from,
                to,
              });
            }}
          />
          <PickerPopup
            title={t("selection.genre")}
            open={list === "genre"}
            onOpenChange={openChange("genre")}
            sheetClassName={sheetClass}
            trigger={
              <Button
                variant="ghost"
                pending={changeGenre.isPending}
                blocked={blocked}
                className="px-3"
              >
                <Tag aria-hidden size={17} />
                {t("selection.genre")}
              </Button>
            }
          >
            <GenreList
              mode="choose"
              value="-"
              onChoose={(genreId) => {
                setList(null);
                changeGenre.mutate({ bookIds: opened.bookIds, genreId });
              }}
            />
          </PickerPopup>
          <span aria-hidden className="mx-1 h-6 w-px bg-border max-md:hidden" />
          <Button
            variant="danger"
            blocked={blocked}
            onClick={remove}
            className="px-3"
          >
            <Trash2 aria-hidden size={17} />
            {t(
              needsQuestion(going) ? "selection.remove" : "selection.removeNow",
            )}
          </Button>
          <Button
            variant="ghost"
            blocked={blocked}
            onClick={onSelectAll}
            className="px-3"
          >
            {t("selection.allShown", { count: shown })}
          </Button>
        </div>
      </section>
      <RemoveBooksDialog
        open={list === "remove"}
        onOpenChange={openChange("remove")}
        books={opened.books.filter((book) => !lent.has(book.id))}
        note={lentNote}
        onRemoved={onDone}
      />
    </>
  );
}

const sheetClass =
  "gap-3 max-md:h-[calc(100dvh-max(48px,env(safe-area-inset-top)+16px))]";

function MovePicker({
  from,
  open,
  onOpenChange,
  pending,
  blocked,
  onChoose,
}: {
  from?: Place;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  blocked: boolean;
  onChoose: (locationId: string | null) => void;
}) {
  const { t } = useTranslation("library");
  return (
    <PickerPopup
      title={t("selection.moveTo")}
      open={open}
      onOpenChange={onOpenChange}
      sheetClassName={sheetClass}
      trigger={
        <Button
          variant="ghost"
          pending={pending}
          blocked={blocked}
          className="px-3"
        >
          <MapPin aria-hidden size={17} />
          {t("selection.move")}
        </Button>
      }
    >
      {from && (
        <p className="px-2 text-ink-muted text-sm leading-5">
          {t("selection.moveFrom", { place: from.name })}
        </p>
      )}
      <Places from={from?.id} onChoose={onChoose} />
    </PickerPopup>
  );
}

function Places({
  from,
  onChoose,
}: {
  from?: string;
  onChoose: (locationId: string | null) => void;
}) {
  const { t } = useTranslation("library");
  const { data: locations = [] } = useQuery(locationsQuery);
  const held = useHeld();
  const createPlace = useCreatePlace();
  /** A place made after the list closed or another was chosen is left alone. */
  const wanted = useRef<symbol>(undefined);
  useEffect(
    () => () => {
      wanted.current = undefined;
    },
    [],
  );
  const choose = (id: string) => {
    wanted.current = undefined;
    onChoose(id || null);
  };
  return (
    <PlaceList
      label={t("selection.moveTo")}
      places={locations.filter(({ id }) => !held.has(`place:${id}`))}
      chosen={from ?? "-"}
      none={{ label: t("selection.noLocation") }}
      latest={readLatest()}
      onCreate={async (name, parentId) => {
        const mine = Symbol();
        wanted.current = mine;
        // Why it was refused is said by whoever makes it.
        const id = await createPlace(name, parentId).catch(() => undefined);
        if (id && wanted.current === mine) choose(id);
      }}
      onChoose={choose}
    />
  );
}

function useMove() {
  const { t } = useTranslation("library");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const offerUndo = useOfferUndo();
  return useMutation({
    mutationFn: ({
      bookIds,
      from,
      to,
    }: {
      bookIds: string[];
      from?: Place;
      to: string | null;
    }) =>
      inParts(bookIds, (part) =>
        unwrap(
          api.books["move-copies"].$post({
            json: { bookIds: part, from: from?.id, to },
          }),
        ),
      ),
    onError: (error) => toast({ message: errorMessage(error), tone: "error" }),
    onSuccess: async ({ sent, answers, error }, { from, to }) => {
      rememberPlace(to);
      await invalidate(queryClient, "catalogue");
      // From the cache: a name that cannot be loaded must not fail the move.
      const place = queryClient
        .getQueryData(locationsQuery.queryKey)
        ?.find(({ id }) => id === to)
        ?.path.join(", ");
      const before = answers.flatMap((answer) => answer.before);
      const { moved, skipped } = moveOutcome(sent, {
        skipped: answers.flatMap((answer) => answer.skipped),
      });
      const message = [
        moved > 0 &&
          (to === null
            ? t("selection.noPlaceNow", { count: moved })
            : place
              ? t("selection.moved", { count: moved, place })
              : t("selection.movedUnnamed", { count: moved })),
        skipped > 0 &&
          (from
            ? t("selection.skippedFrom", { count: skipped, place: from.name })
            : t("selection.skipped", { count: skipped })),
        error && errorMessage(error),
      ]
        .filter(Boolean)
        .join(" ");
      if (before.length === 0) {
        toast({ message });
        return;
      }
      offerUndo(
        message,
        chunked(before),
        async (items) =>
          (
            await unwrap(
              api.books["move-copies"].back.$post({
                json: { items, from: to },
              }),
            )
          ).skipped,
        (count) => t("selection.wentOn", { count }),
      );
    },
  });
}

function useChangeGenre() {
  const { t } = useTranslation("library");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const genreName = useGenreName();
  const offerUndo = useOfferUndo();
  return useMutation({
    mutationFn: ({
      bookIds,
      genreId,
    }: {
      bookIds: string[];
      genreId: string | null;
    }) =>
      inParts(bookIds, (part) =>
        unwrap(api.books.genre.$post({ json: { bookIds: part, genreId } })),
      ),
    onError: (error) => toast({ message: errorMessage(error), tone: "error" }),
    onSuccess: async ({ sent, answers, error }, { genreId }) => {
      await invalidate(queryClient, "catalogue");
      // From the cache, as a place's name.
      const genre = queryClient
        .getQueryData(genresQuery.queryKey)
        ?.find(({ id }) => id === genreId);
      const before = answers.flatMap((answer) => answer.before);
      const count = sent.length;
      const message = [
        genreId === null
          ? t("selection.genreCleared", { count })
          : genre
            ? t("selection.genreSet", { count, genre: genreName(genre) })
            : t("selection.genreChanged", { count }),
        error && errorMessage(error),
      ]
        .filter(Boolean)
        .join(" ");
      if (before.length === 0) {
        toast({ message });
        return;
      }
      offerUndo(
        message,
        chunked(before),
        async (items) =>
          (
            await unwrap(
              api.books.genre.back.$post({ json: { items, from: genreId } }),
            )
          ).skipped,
        (count) => t("selection.genreWentOn", { count }),
      );
    },
  });
}
