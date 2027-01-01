import { toneOf } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, type Ref, useLayoutEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { AccountMenu } from "../../components/shell/account-menu";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { useRoom } from "../../lib/room";
import { ListenButton } from "../audiobooks/listen-button";
import { audiobookOf } from "../audiobooks/queries";
import { useGenreName } from "../genres/queries";
import { knownBook, type LibraryItem } from "../library/queries";
import {
  lastLibraryFilters,
  useReturnToLibrary,
} from "../library/return-to-library";
import { readableEpubOf } from "../reader/queries";
import { ReadButton } from "../reader/read-button";
import { YourReading } from "../reading/book-reading";
import { BookAside } from "./book-aside";
import { BookCover } from "./book-cover";
import {
  CoverLoading,
  FactsLoading,
  lateIn,
  SectionsLoading,
  TitleLoading,
} from "./book-page-loading";
import { CopiesAndFiles } from "./copies-and-files";
import { CoverButton, CoverPicker, type PickedCover } from "./cover-picker";
import { EditBookDialog } from "./edit-book-dialog";
import { FormatIcon } from "./format-icon";
import { useHoldBooks, useIsUploading, useLastToGo } from "./hold-removal";
import {
  type BookDetail,
  bookQuery,
  type Candidate,
  chooseCover,
  refreshCatalogue,
  uploadCover,
} from "./queries";
import { heldBook, needsQuestion, removableBook } from "./removal";
import { RemoveBooksDialog } from "./remove-books-dialog";
import { RemovedBook } from "./removed-book";
import { sectionTitle } from "./section-title";

/** The dialog the book page shows. */
type BookDialog = "cover" | "edit" | "remove";

export function BookPage() {
  const { t } = useTranslation("books");
  const { bookId } = useParams({ from: "/_app/books/$bookId" });
  const { data: book, error, isError, refetch } = useQuery(bookQuery(bookId));
  const queryClient = useQueryClient();
  const shown = book ?? knownBook(queryClient, bookId);
  const back = useReturnToLibrary(bookId);
  const navigate = useNavigate();
  useDocumentTitle(shown?.title);
  useRoom(isError ? null : shown && toneOf(shown.coverUrl));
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
    <Link {...back} className="mt-2 inline-block font-semibold">
      {t("page.backToLibrary")}
    </Link>
  );
  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState>
        <p>{t("page.notFound")}</p>
        {toLibrary}
      </EmptyState>
    );
  }
  if (isError) {
    return <QueryError error={error} onRetry={() => void refetch()} />;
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
    <div
      className={cn("flex flex-col gap-6", !shown && lateIn.className)}
      style={shown ? undefined : lateIn.style}
    >
      <div className="-mx-2 -mt-2 flex h-11 items-center justify-between md:hidden">
        <Link
          {...back}
          className="flex h-11 items-center gap-0.5 pr-3 font-medium text-base no-underline"
        >
          <ChevronLeft aria-hidden size={24} />
          {t("page.library")}
        </Link>
        <div className="flex items-center gap-1">
          {!isGoing && (
            <button
              type="button"
              onClick={() => setDialog("edit")}
              className="h-11 min-w-11 cursor-pointer px-2 font-medium text-accent text-base"
            >
              {t("page.edit")}
            </button>
          )}
          <AccountMenu variant="avatar" />
        </div>
      </div>
      <nav
        aria-label={t("page.breadcrumb")}
        className="hidden items-center gap-1.5 text-[13px] text-ink-muted leading-[18px] md:flex"
      >
        <Link {...back} className="text-ink-muted no-underline">
          {t("page.library")}
        </Link>
        <ChevronRight aria-hidden size={14} />
        <span className="truncate text-ink">{shown?.title}</span>
      </nav>

      <div className="grid items-start gap-6 md:gap-8 xl:grid-cols-[minmax(0,1fr)_340px] xl:grid-rows-[auto_auto_1fr] xl:gap-x-10">
        <BookHeader
          titleRef={title}
          book={book}
          shown={shown}
          isGoing={isGoing}
          onEdit={() => setDialog("edit")}
          onChooseCover={() => setDialog("cover")}
        />
        {book ? (
          <>
            <div className="min-w-0 empty:hidden xl:col-start-1">
              <YourReading key={book.id} book={book} />
            </div>
            <aside className="flex flex-col gap-4 empty:hidden max-xl:contents xl:col-start-2 xl:row-span-3 xl:row-start-1">
              <BookAside book={book} />
            </aside>
            <div className="flex min-w-0 flex-col gap-8 xl:col-start-1">
              <CopiesAndFiles book={book} />
              <Details book={book} />
              {!isUploading && (
                <button
                  type="button"
                  onClick={remove}
                  className="h-11 cursor-pointer self-start font-medium text-danger text-sm hover:underline"
                >
                  {t(
                    needsQuestion(books) ? "remove.action" : "remove.actionNow",
                  )}
                </button>
              )}
            </div>
          </>
        ) : (
          <SectionsLoading />
        )}
      </div>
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

function BookHeader({
  titleRef,
  book,
  shown,
  isGoing,
  onEdit,
  onChooseCover,
}: {
  titleRef: Ref<HTMLHeadingElement>;
  book: BookDetail | undefined;
  /** The book, or what a list has shown of it while its details load. */
  shown: BookDetail | LibraryItem | undefined;
  /** It is about to leave the library, so nothing of it can be changed. */
  isGoing: boolean;
  onEdit: () => void;
  onChooseCover: () => void;
}) {
  const { t } = useTranslation(["books", "series"]);
  const format = useFormat();
  const length = book?.duration ? format.length(book.duration) : null;
  const facts = [
    book?.publishedYear,
    book?.pageCount && t("page.pages", { count: book.pageCount }),
    length && (
      <span
        role="img"
        aria-label={t("page.length", { length })}
        title={t("page.length", { length })}
        className="inline-flex items-center gap-1 align-bottom"
      >
        <FormatIcon format="audiobook" size={14} />
        {length}
      </span>
    ),
    book?.language && format.language(book.language),
  ].filter(Boolean);

  return (
    <div className="flex min-w-0 gap-4 md:flex-wrap md:gap-7 xl:col-start-1">
      <div
        inert={isGoing}
        className="flex w-[108px] shrink-0 flex-col items-center gap-0.5 md:w-[180px]"
      >
        {shown ? (
          <CoverButton
            onClick={onChooseCover}
            badgeClassName={cn(
              "right-1.5 bottom-1.5 size-8 md:right-2 md:bottom-2 md:size-11",
              isGoing && "invisible",
            )}
            travels={shown.id}
          >
            <BookCover
              id={shown.id}
              title={shown.title}
              authors={shown.authors}
              imageUrl={shown.coverUrl}
              smallUrl={shown.thumbnailUrl}
              size="page"
            />
          </CoverButton>
        ) : (
          <CoverLoading />
        )}
      </div>
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1 break-words pt-1 md:gap-2.5 md:pt-0">
        {shown ? (
          <h1
            ref={titleRef}
            tabIndex={-1}
            className="font-semibold font-serif text-2xl leading-[29px] outline-none [overflow-wrap:anywhere] md:text-[34px] md:leading-10"
          >
            {shown.title}
          </h1>
        ) : (
          <TitleLoading />
        )}
        {book?.subtitle && (
          <p className="text-base text-ink-muted leading-6 [overflow-wrap:anywhere]">
            {book.subtitle}
          </p>
        )}
        <p className="text-base leading-[22px] [overflow-wrap:anywhere] md:text-[17px] md:leading-6">
          {shown?.authors.join(", ")}
        </p>
        {book && book.narrators.length > 0 && (
          <p className="text-ink-muted text-sm leading-5 [overflow-wrap:anywhere]">
            {t("page.readBy")}{" "}
            {book.narrators.map((name, index) => (
              <Fragment key={name}>
                {index > 0 && ", "}
                <Link
                  to="/library"
                  search={{ narrator: name }}
                  className="font-medium text-accent hover:text-accent-hover"
                >
                  {name}
                </Link>
              </Fragment>
            ))}
          </p>
        )}
        {book?.series && (
          <p className="text-ink-muted text-sm leading-5">
            {book.series.position !== null ? (
              <Trans
                ns="series"
                i18nKey="bookOf"
                values={{
                  position: book.series.position,
                  name: book.series.name,
                }}
                components={{
                  1: (
                    <Link
                      to="/library"
                      search={{ series: book.series.id }}
                      className="font-medium text-accent hover:text-accent-hover"
                    />
                  ),
                }}
              />
            ) : (
              <Trans
                ns="series"
                i18nKey="partOf"
                values={{ name: book.series.name }}
                components={{
                  1: (
                    <Link
                      to="/library"
                      search={{ series: book.series.id }}
                      className="font-medium text-accent hover:text-accent-hover"
                    />
                  ),
                }}
              />
            )}
          </p>
        )}
        {facts.length > 0 && (
          <p className="text-ink-muted text-sm leading-5">
            {facts.map((fact, index) => (
              // The list is rebuilt whole, so the place is a fine key.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <Fragment key={index}>
                {index > 0 && " · "}
                {fact}
              </Fragment>
            ))}
          </p>
        )}
        {book ? (
          <BookActions book={book} isGoing={isGoing} onEdit={onEdit} />
        ) : (
          <FactsLoading />
        )}
        {book?.description && (
          <p className="mt-1.5 max-w-[520px] whitespace-pre-line text-[15px] leading-6">
            {book.description}
          </p>
        )}
      </div>
    </div>
  );
}

const headerButton =
  "h-11 whitespace-nowrap rounded-[10px] px-4 text-[15px] md:h-[38px] md:rounded-lg md:px-3.5 md:text-sm";

/** The files the header opens: the audiobook and the EPUB the browser reads. */
function openable(book: BookDetail) {
  const audiobook = audiobookOf(book);
  return {
    listen: audiobook && !audiobook.missing ? audiobook : undefined,
    read: readableEpubOf(book),
  };
}

/**
 * Opening the book (listen, read) at every width, then editing, which phones
 * have in the top bar instead.
 */
function BookActions({
  book,
  isGoing,
  onEdit,
}: {
  book: BookDetail;
  isGoing: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation("books");
  const { listen, read } = openable(book);

  return (
    <div
      className={cn(
        "mt-2 flex flex-wrap gap-2",
        !listen && !read && "max-md:hidden",
      )}
    >
      {listen && (
        <ListenButton book={book} fileId={listen.id} className={headerButton} />
      )}
      {read && (
        <ReadButton
          fileId={read.id}
          variant={listen ? "secondary" : "primary"}
          className={headerButton}
        />
      )}
      <Button
        variant="secondary"
        onClick={onEdit}
        className={cn(headerButton, "max-md:hidden", isGoing && "invisible")}
      >
        {t("page.editDetails")}
      </Button>
    </div>
  );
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

function Details({ book }: { book: BookDetail }) {
  const { t } = useTranslation(["books", "genres"]);
  const format = useFormat();
  const genreName = useGenreName();
  return (
    <section aria-labelledby="details-title" className="flex flex-col gap-3">
      <h2 id="details-title" className={sectionTitle}>
        {t("details.title")}
      </h2>
      <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm leading-5 md:grid-cols-[140px_minmax(0,1fr)]">
        <dt className="text-ink-muted">{t("genres:genre")}</dt>
        <dd>{book.genre ? genreName(book.genre) : t("genres:none")}</dd>
        <dt className="text-ink-muted">{t("details.isbn")}</dt>
        <dd className="tabular-nums">
          {book.isbns.length > 0 ? book.isbns.join(" · ") : t("details.none")}
        </dd>
        <dt className="text-ink-muted">{t("details.added")}</dt>
        <dd>
          {book.createdBy
            ? t("details.addedBy", {
                date: format.date(book.createdAt),
                name: book.createdBy.name,
              })
            : format.date(book.createdAt)}
        </dd>
        <dt className="text-ink-muted">{t("details.metadata")}</dt>
        <dd>
          {book.sources.length > 0
            ? format.list(
                book.sources.map((source) =>
                  t(`sources.${source as Candidate["sources"][number]}`),
                ),
              )
            : t("details.manual")}
        </dd>
      </dl>
    </section>
  );
}
