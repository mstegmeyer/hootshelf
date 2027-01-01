import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDock } from "../../components/shell/dock";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { useHoldBooks } from "../books/hold-removal";
import { needsQuestion, type Removable } from "../books/removal";
import { RemoveBooksDialog } from "../books/remove-books-dialog";
import { GenreSelect } from "../genres/genre-select";
import { rememberPlace } from "../locations/latest";
import { LocationSelect } from "../locations/location-select";
import type { NewPlace } from "../locations/new-place";
import { moveOutcome } from "./selection";

type Dialogs = "move" | "genre" | "remove" | null;

/**
 * The bar at the bottom of the library in selection mode: the count, "Move…",
 * "Genre…", "Remove", "Select all shown" and "Cancel". It sits above the menu and
 * the player bar; Escape leaves selection mode as Cancel does.
 */
export function SelectionBar({
  bookIds,
  books,
  from,
  blocked,
  onSelectAll,
  onDone,
}: {
  /** The selected books shown. */
  bookIds: string[];
  /** The same books, for what removing them takes along. */
  books: Removable[];
  /** The location filter: only the copies there or inside move. */
  from?: { id: string; name: string };
  /** While the books shown are still those of the filter before. */
  blocked: boolean;
  onSelectAll: () => void;
  /** Leaves selection mode. */
  onDone: () => void;
}) {
  const { t } = useTranslation("library");
  const bar = useDock("bar");
  const holdBooks = useHoldBooks();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const selected = { bookIds, books, from };
  /** What a window is about, even if Back changes the filter behind it. */
  const [opened, setOpened] = useState(selected);

  useEffect(() => {
    if (dialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onDone();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dialog, onDone]);

  const none = bookIds.length === 0;
  const open = (which: Dialogs) => {
    setOpened(selected);
    setDialog(which);
  };
  const openChange = (which: Dialogs) => (open: boolean) =>
    setDialog(open ? which : null);

  const remove = () => {
    if (needsQuestion(books)) {
      open("remove");
      return;
    }
    holdBooks(books);
    onDone();
  };

  return (
    <>
      <section
        ref={bar}
        aria-label={t("selection.bar")}
        className="width-before-scroll-bar fixed inset-x-0 bottom-[calc(var(--dock)+8px)] z-30 px-2.5 md:right-(--sheet-right) md:left-(--sheet-left) print:hidden"
      >
        <div className="mx-auto flex max-w-[760px] flex-wrap items-center gap-2 rounded-2xl bg-ink p-2 pl-4 text-on-ink shadow-float forced-colors:border [--focus:var(--color-on-ink)]">
          <p
            aria-live="polite"
            className="order-1 mr-auto font-semibold text-sm leading-5"
          >
            {t("selection.count", { count: bookIds.length })}
          </p>
          <div className="order-3 grid w-full grid-cols-3 gap-2 md:order-2 md:flex md:w-auto">
            <Button
              disabled={none}
              blocked={blocked}
              onClick={() => open("move")}
              className="disabled:opacity-50 max-md:px-2"
            >
              {t("selection.move")}
            </Button>
            <Button
              disabled={none}
              blocked={blocked}
              onClick={() => open("genre")}
              className="disabled:opacity-50 max-md:px-2"
            >
              {t("selection.genre")}
            </Button>
            <Button
              disabled={none}
              blocked={blocked}
              onClick={remove}
              className="disabled:opacity-50 max-md:px-2"
            >
              {t(
                needsQuestion(books)
                  ? "selection.remove"
                  : "selection.removeNow",
              )}
            </Button>
          </div>
          <div className="order-2 flex md:order-3">
            <Button
              variant="ghost"
              blocked={blocked}
              onClick={onSelectAll}
              className="px-3 text-on-ink hover:bg-on-ink/10 hover:text-on-ink active:bg-on-ink/10"
            >
              {t("selection.selectAll")}
            </Button>
            <Button
              variant="ghost"
              onClick={onDone}
              className="px-3 text-on-ink hover:bg-on-ink/10 hover:text-on-ink active:bg-on-ink/10"
            >
              {t("selection.cancel")}
            </Button>
          </div>
        </div>
      </section>
      <MoveDialog
        open={dialog === "move"}
        onOpenChange={openChange("move")}
        bookIds={opened.bookIds}
        from={opened.from}
        onDone={onDone}
      />
      <GenreDialog
        open={dialog === "genre"}
        onOpenChange={openChange("genre")}
        bookIds={opened.bookIds}
        onDone={onDone}
      />
      <RemoveBooksDialog
        open={dialog === "remove"}
        onOpenChange={openChange("remove")}
        books={opened.books}
        onRemoved={onDone}
      />
    </>
  );
}

function MoveDialog({
  open,
  onOpenChange,
  bookIds,
  from,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookIds: string[];
  from?: { id: string; name: string };
  onDone: () => void;
}) {
  const { t } = useTranslation(["library", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [to, setTo] = useState("");
  const newPlace: NewPlace = useRef(undefined);
  const move = useMutation({
    mutationFn: async () => {
      // A place still being made counts as chosen.
      const place = (await newPlace.current) ?? (to || null);
      const result = await unwrap(
        api.books["move-copies"].$post({
          json: { bookIds, from: from?.id, to: place },
        }),
      );
      rememberPlace(place);
      return result;
    },
    onSuccess: async (result) => {
      await invalidate(queryClient, "catalogue");
      const { moved, skipped } = moveOutcome(bookIds, result);
      const message = [t("selection.moved", { count: moved })];
      if (skipped > 0) {
        message.push(
          from
            ? t("selection.skippedFrom", { count: skipped, place: from.name })
            : t("selection.skipped", { count: skipped }),
        );
      }
      toast({ message: message.join(" ") });
      onDone();
    },
  });

  const openChange = (next: boolean) => {
    onOpenChange(next);
    if (!next) return;
    setTo("");
    move.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    move.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogContent title={t("selection.moveTitle")}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <LocationSelect
            newPlace={newPlace}
            label={t("selection.moveTo")}
            noneLabel={t("selection.noLocation")}
            autoFocus
            value={to}
            onChange={setTo}
          />
          {from && (
            <p className="text-ink-muted text-sm leading-5">
              {t("selection.moveFrom", { place: from.name })}
            </p>
          )}
          <FormError>
            {move.error ? errorMessage(move.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" pending={move.isPending}>
              {t("selection.moveSubmit")}
            </Button>
            <DialogClose asChild>
              <Button variant="secondary">{t("common:form.cancel")}</Button>
            </DialogClose>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GenreDialog({
  open,
  onOpenChange,
  bookIds,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bookIds: string[];
  onDone: () => void;
}) {
  const { t } = useTranslation(["library", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [genreId, setGenreId] = useState("");
  const change = useMutation({
    mutationFn: () =>
      unwrap(
        api.books.genre.$post({
          json: { bookIds, genreId: genreId || null },
        }),
      ),
    onSuccess: async () => {
      await invalidate(queryClient, "catalogue");
      toast({
        message: t("selection.genreSet", { count: bookIds.length }),
      });
      onDone();
    },
  });

  const openChange = (next: boolean) => {
    onOpenChange(next);
    if (!next) return;
    setGenreId("");
    change.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogContent title={t("selection.genreTitle")}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <GenreSelect autoFocus value={genreId} onChange={setGenreId} />
          <FormError>
            {change.error ? errorMessage(change.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" pending={change.isPending}>
              {t("selection.genreSubmit")}
            </Button>
            <DialogClose asChild>
              <Button variant="secondary">{t("common:form.cancel")}</Button>
            </DialogClose>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
