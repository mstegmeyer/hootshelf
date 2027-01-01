import { toneOf } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { NotFoundPage, QueryError } from "../../components/shell/error-states";
import { EmptyState } from "../../components/shell/page-header";
import { Sheet } from "../../components/shell/stage";
import { ApiError } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { useHeld } from "../../lib/held";
import { useRoom } from "../../lib/room";
import { knownBook } from "../library/queries";
import { lastLibraryFilters } from "../library/return-to-library";
import { BookMarks } from "../marks/book-marks";
import { YourReading } from "../reading/book-reading";
import { BookHead } from "./book-head";
import { CopiesAndFiles } from "./copies-and-files";
import { CoverPicker, type PickedCover } from "./cover-picker";
import { Details } from "./details";
import { EditBookDialog } from "./edit-book-dialog";
import { useHoldBooks, useIsUploading, useLastToGo } from "./hold-removal";
import {
  type BookDetail,
  bookQuery,
  chooseCover,
  refreshCatalogue,
  uploadCover,
} from "./queries";
import { heldBook, needsQuestion, removableBook } from "./removal";
import { RemoveBooksDialog } from "./remove-books-dialog";
import { RemovedBook } from "./removed-book";

/** The dialog the book page shows. */
type BookDialog = "cover" | "edit" | "remove";

export function BookPage() {
  const { t } = useTranslation("books");
  const { bookId } = useParams({ from: "/_app/books/$bookId" });
  const { data: book, error, isError, refetch } = useQuery(bookQuery(bookId));
  const queryClient = useQueryClient();
  const shown = book ?? knownBook(queryClient, bookId);
  const navigate = useNavigate();
  useDocumentTitle(shown?.title);
  const isNotFound = error instanceof ApiError && error.status === 404;
  useRoom(
    isNotFound || (isError && !shown) ? null : shown && toneOf(shown.coverUrl),
  );
  const [dialog, setDialog] = useState<BookDialog | null>(null);
  const dialogOpenChange = (which: BookDialog) => (open: boolean) =>
    setDialog(open ? which : null);
  const holdBooks = useHoldBooks();
  // The page stays as it was until the library has taken its place.
  const [isLeaving, setIsLeaving] = useState(false);
  const isRemoved = useHeld().has(heldBook(bookId)) && !isLeaving;
  const title = useFocusOnReturn(isRemoved);
  // What is changed or added now would be lost with it.
  const isGoing = useLastToGo(book) !== undefined;
  const isUploading = useIsUploading(bookId);

  const toLibrary = (
    <Link
      to="/library"
      search={lastLibraryFilters()}
      className="mt-2 inline-block font-semibold"
    >
      {t("page.backToLibrary")}
    </Link>
  );
  if (isNotFound) {
    // One that was here and has gone is not a wrong address.
    if (!book) return <NotFoundPage />;
    return (
      <EmptyState>
        <p>{t("page.notFound")}</p>
        {toLibrary}
      </EmptyState>
    );
  }
  if (isRemoved && shown) {
    return <RemovedBook book={shown}>{toLibrary}</RemovedBook>;
  }

  const leave = () =>
    navigate({
      to: "/library",
      search: lastLibraryFilters(),
      replace: true,
      viewTransition: false,
    });
  const books = book ? [removableBook(book)] : [];
  const remove = () => {
    if (needsQuestion(books)) {
      setDialog("remove");
      return;
    }
    setIsLeaving(true);
    holdBooks(books);
    void leave();
  };

  // One page before and after the details have come: the browser stops moving
  // a cover that is replaced by another element on its way.
  return (
    <div>
      <BookHead
        bookId={bookId}
        titleRef={title}
        book={book}
        shown={shown}
        isGoing={isGoing}
        onEdit={() => setDialog("edit")}
        onChooseCover={() => setDialog("cover")}
        onRemove={isUploading ? undefined : remove}
        removeLabel={t(
          needsQuestion(books) ? "remove.action" : "remove.actionNow",
        )}
      />
      <Sheet className="grid items-start gap-8 pb-8 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-x-10">
        {isError && !book && (
          <QueryError error={error} onRetry={() => void refetch()} />
        )}
        {book && (
          <>
            <div className="flex min-w-0 flex-col gap-8">
              <YourReading key={book.id} book={book} />
              <Details book={book} />
            </div>
            <div className="flex min-w-0 flex-col gap-8">
              <CopiesAndFiles book={book} />
              <BookMarks bookId={book.id} />
            </div>
          </>
        )}
      </Sheet>
      {book && (
        <>
          <BookCoverPicker
            book={book}
            open={dialog === "cover"}
            onOpenChange={dialogOpenChange("cover")}
          />
          <EditBookDialog
            book={book}
            open={dialog === "edit"}
            onOpenChange={dialogOpenChange("edit")}
          />
          <RemoveBooksDialog
            books={books}
            open={dialog === "remove"}
            onOpenChange={dialogOpenChange("remove")}
            onRemoved={leave}
          />
        </>
      )}
    </div>
  );
}

/** For the title: gives it the focus that was on "Undo" in the book's place. */
function useFocusOnReturn(isRemoved: boolean) {
  const title = useRef<HTMLHeadingElement>(null);
  const wasRemoved = useRef(isRemoved);
  useLayoutEffect(() => {
    if (wasRemoved.current && document.activeElement === document.body) {
      title.current?.focus({ preventScroll: true });
    }
    wasRemoved.current = isRemoved;
  }, [isRemoved]);
  return title;
}

/** Choosing a cover here saves it at once. */
function BookCoverPicker({
  book,
  open,
  onOpenChange,
}: {
  book: BookDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (cover: PickedCover) =>
      "file" in cover
        ? uploadCover(book.id, cover.file)
        : chooseCover(book.id, cover.url),
    onSuccess: async () => {
      await refreshCatalogue(queryClient);
      onOpenChange(false);
    },
  });

  return (
    <CoverPicker
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        save.reset();
      }}
      isbns={book.isbns}
      language={book.language}
      title={book.title}
      authors={book.authors}
      currentCover={
        book.thumbnailUrl ? { previewUrl: book.thumbnailUrl } : null
      }
      saved
      pending={save.isPending}
      error={save.error}
      onUse={(cover) => cover && save.mutate(cover)}
    />
  );
}
