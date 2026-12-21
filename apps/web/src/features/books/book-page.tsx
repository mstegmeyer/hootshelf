import { fromIsoDate } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  MoreHorizontal,
} from "lucide-react";
import { Fragment, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { AccountMenu } from "../../components/shell/account-menu";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState } from "../../components/shell/page-header";
import { Button, buttonVariants, rowButton } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import {
  AddAudiobookDialog,
  AudiobookSection,
} from "../audiobooks/audiobook-section";
import { ListenButton } from "../audiobooks/listen-button";
import { audiobookOf } from "../audiobooks/queries";
import { useGenreName } from "../genres/queries";
import {
  lastLibraryFilters,
  useReturnToLibrary,
} from "../library/return-to-library";
import { formatPath } from "../locations/queries";
import { readableEpubOf } from "../reader/queries";
import { ReadButton } from "../reader/read-button";
import { BookAside } from "./book-aside";
import { BookCover } from "./book-cover";
import {
  AddCopyDialog,
  MoveCopyDialog,
  RemoveCopyDialog,
} from "./copy-dialogs";
import { CopyLoanActions } from "./copy-loan-actions";
import {
  EbookSection,
  type EbookUpload,
  ebookFilesOf,
  useEbookUpload,
} from "./ebook-section";
import { EditBookDialog } from "./edit-book-dialog";
import { FormatIcon } from "./format-icon";
import {
  type BookDetail,
  bookQuery,
  type Candidate,
  type CopyDetail,
  lookUpCover,
  refreshCatalogue,
} from "./queries";
import { removableBook } from "./removal";
import { RemoveBooksDialog } from "./remove-books-dialog";
import { StatusLine } from "./status-line";

/** The dialog the book page shows, opened from its header or its "Edit" menu. */
type BookDialog = "edit" | "remove";

export function BookPage() {
  const { t } = useTranslation("books");
  const { bookId } = useParams({ from: "/_app/books/$bookId" });
  const { data: book, error, isError, refetch } = useQuery(bookQuery(bookId));
  const back = useReturnToLibrary(bookId);
  const navigate = useNavigate();
  useDocumentTitle(book?.title);
  const [dialog, setDialog] = useState<BookDialog | null>(null);
  const dialogOpenChange = (which: BookDialog) => (open: boolean) =>
    setDialog(open ? which : null);

  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState>
        <p>{t("page.notFound")}</p>
        <Link {...back} className="mt-2 inline-block font-semibold">
          {t("page.backToLibrary")}
        </Link>
      </EmptyState>
    );
  }
  if (isError) {
    return <QueryError error={error} onRetry={() => void refetch()} />;
  }
  if (!book) return null;

  return (
    <div className="flex flex-col gap-6">
      <div className="-mx-2 -mt-2 flex h-11 items-center justify-between md:hidden">
        <Link
          {...back}
          className="flex h-11 items-center gap-0.5 pr-3 font-medium text-base no-underline"
        >
          <ChevronLeft aria-hidden size={24} />
          {t("page.library")}
        </Link>
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger className="h-11 min-w-11 cursor-pointer px-2 font-medium text-accent text-base">
              {t("page.edit")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setDialog("edit")}>
                {t("page.editDetails")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setDialog("remove")}
                className="text-danger data-[highlighted]:text-danger"
              >
                {t("remove.action")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
        <span className="truncate text-ink">{book.title}</span>
      </nav>

      <div className="grid items-start gap-6 md:gap-8 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-x-10">
        <BookHeader book={book} onOpen={setDialog} />
        <aside className="flex flex-col gap-4 empty:hidden max-xl:contents xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <BookAside book={book} />
        </aside>
        <BookContents book={book} />
      </div>
      <EditBookDialog
        book={book}
        open={dialog === "edit"}
        onOpenChange={dialogOpenChange("edit")}
      />
      <RemoveBooksDialog
        books={[removableBook(book)]}
        open={dialog === "remove"}
        onOpenChange={dialogOpenChange("remove")}
        onRemoved={() =>
          navigate({
            to: "/library",
            search: lastLibraryFilters(),
            replace: true,
          })
        }
      />
    </div>
  );
}

function BookHeader({
  book,
  onOpen,
}: {
  book: BookDetail;
  onOpen: (dialog: BookDialog) => void;
}) {
  const { t } = useTranslation(["books", "series"]);
  const format = useFormat();
  const length = book.duration ? format.length(book.duration) : null;
  const facts = [
    book.publishedYear,
    book.pageCount && t("page.pages", { count: book.pageCount }),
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
    book.language && format.language(book.language),
  ].filter(Boolean);

  return (
    <div className="flex min-w-0 gap-4 md:flex-wrap md:gap-7 xl:col-start-1">
      <div className="flex w-[108px] shrink-0 flex-col items-center gap-0.5 md:w-[180px]">
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          imageUrl={book.coverUrl}
          size="page"
        />
        {!book.coverUrl && book.isbns.length > 0 && (
          <CoverLookup bookId={book.id} />
        )}
      </div>
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1 break-words pt-1 md:gap-2.5 md:pt-0">
        <h1 className="font-semibold font-serif text-2xl leading-[29px] [overflow-wrap:anywhere] md:text-[34px] md:leading-10">
          {book.title}
        </h1>
        {book.subtitle && (
          <p className="text-base text-ink-muted leading-6 [overflow-wrap:anywhere]">
            {book.subtitle}
          </p>
        )}
        <p className="text-base leading-[22px] [overflow-wrap:anywhere] md:text-[17px] md:leading-6">
          {book.authors.join(", ")}
        </p>
        {book.series && (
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
        <BookActions book={book} onOpen={onOpen} />
        {book.description && (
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

/**
 * What you can do with the book (listen, continue, download) at every
 * width, then editing, which phones have in the top bar instead.
 */
function BookActions({
  book,
  onOpen,
}: {
  book: BookDetail;
  onOpen: (dialog: BookDialog) => void;
}) {
  const { t } = useTranslation("books");
  const audiobook = audiobookOf(book);
  const listen = audiobook && !audiobook.missing ? audiobook : undefined;
  const readableEpub = readableEpubOf(book);
  const ebook = downloadableEbook(book);

  return (
    <div
      className={cn(
        "mt-2 flex flex-wrap gap-2",
        !listen && !readableEpub && !ebook && "max-md:hidden",
      )}
    >
      {listen && (
        <ListenButton book={book} fileId={listen.id} className={headerButton} />
      )}
      {readableEpub && (
        <ReadButton
          bookId={book.id}
          fileId={readableEpub.id}
          variant={listen ? "secondary" : "primary"}
          className={headerButton}
        />
      )}
      {ebook?.url && (
        <a
          href={ebook.url}
          download
          className={cn(
            buttonVariants({
              variant: listen || readableEpub ? "secondary" : "primary",
            }),
            "gap-2",
            headerButton,
          )}
        >
          <Download aria-hidden size={16} />
          {t("page.downloadEbook")}
        </a>
      )}
      <Button
        variant="secondary"
        onClick={() => onOpen("edit")}
        className={cn(headerButton, "max-md:hidden")}
      >
        {t("page.editDetails")}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("remove.more")}
          className="flex size-[38px] cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink max-md:hidden"
        >
          <MoreHorizontal aria-hidden size={18} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem
            onSelect={() => onOpen("remove")}
            className="text-danger data-[highlighted]:text-danger"
          >
            {t("remove.action")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/**
 * The copies and files the book has, each in its section, and buttons
 * adding the ones it has not.
 */
function BookContents({ book }: { book: BookDetail }) {
  const ebookUpload = useEbookUpload(book);
  const hasEbook = ebookFilesOf(book).length > 0;
  return (
    <div className="flex min-w-0 flex-col gap-8 xl:col-start-1">
      <Copies book={book} />
      <EbookSection
        book={book}
        upload={ebookUpload}
        titleClass={sectionTitle}
      />
      <AudiobookSection book={book} titleClass={sectionTitle} />
      <MissingActions
        book={book}
        ebookUpload={hasEbook ? undefined : ebookUpload}
      />
      <Details book={book} />
    </div>
  );
}

/** "Add a copy" and a button per format without a file. */
function MissingActions({
  book,
  ebookUpload,
}: {
  book: BookDetail;
  ebookUpload?: EbookUpload;
}) {
  const { t } = useTranslation(["books", "audiobooks"]);
  const noCopy = book.copies.length === 0;
  const noAudiobook = !audiobookOf(book);
  if (!noCopy && !ebookUpload && !noAudiobook) return null;

  return (
    <div className="-mt-4 flex flex-col gap-2 first:mt-0">
      <div className="flex flex-wrap items-center gap-2">
        {noCopy && (
          <AddCopyDialog
            book={book}
            trigger={
              <button
                type="button"
                className="mr-2 h-11 cursor-pointer font-semibold text-accent text-sm hover:text-accent-hover md:h-9"
              >
                {t("copies.add")}
              </button>
            }
          />
        )}
        {ebookUpload && (
          <Button
            variant="secondary"
            className={rowButton}
            disabled={ebookUpload.pending}
            onClick={ebookUpload.pick}
          >
            <FormatIcon format="ebook" />
            {ebookUpload.pending ? t("ebook.uploading") : t("ebook.add")}
          </Button>
        )}
        {noAudiobook && (
          <AddAudiobookDialog
            book={book}
            trigger={
              <Button variant="secondary" className={rowButton}>
                <FormatIcon format="audiobook" />
                {t("audiobooks:section.add")}
              </Button>
            }
          />
        )}
      </div>
      {ebookUpload?.panel}
    </div>
  );
}

/** The e-book to download from the header: the EPUB when there are both. */
const downloadableEbook = (book: BookDetail) => {
  const files = ebookFilesOf(book).filter((file) => !file.missing && file.url);
  return files.find((file) => file.format === "epub") ?? files[0];
};

function CoverLookup({ bookId }: { bookId: string }) {
  const { t } = useTranslation(["books", "common"]);
  const queryClient = useQueryClient();
  const lookUp = useMutation({
    mutationFn: () => lookUpCover(bookId),
    onSuccess: () => refreshCatalogue(queryClient),
  });
  const code = lookUp.error instanceof ApiError ? lookUp.error.code : null;
  return (
    <>
      <button
        type="button"
        onClick={() => lookUp.mutate()}
        disabled={lookUp.isPending}
        className="h-11 cursor-pointer whitespace-nowrap font-semibold text-accent text-sm hover:text-accent-hover disabled:cursor-default disabled:opacity-60 md:h-[34px] md:px-2"
      >
        {t("page.lookUpCover")}
      </button>
      {lookUp.error && (
        <p
          role="status"
          className="text-center text-[13px] text-ink-muted leading-[18px]"
        >
          {code === "cover_not_found"
            ? t("page.coverNotFound")
            : code === "metadata_unavailable"
              ? t("lookup.unavailable")
              : t("common:errors.generic")}
        </p>
      )}
    </>
  );
}

const sectionTitle =
  "font-semibold text-ink-muted text-xs uppercase leading-[18px] tracking-[0.06em] md:font-serif md:text-ink md:text-xl md:normal-case md:leading-[26px] md:tracking-normal";

function Copies({ book }: { book: BookDetail }) {
  const { t } = useTranslation("books");
  if (book.copies.length === 0) return null;
  return (
    <section
      aria-labelledby="copies-title"
      className="flex flex-col gap-2 md:gap-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="copies-title" className={sectionTitle}>
          {t("copies.title")}
        </h2>
        <AddCopyDialog
          book={book}
          trigger={
            <button
              type="button"
              className="h-11 cursor-pointer px-2 font-semibold text-accent text-sm hover:text-accent-hover md:h-[34px]"
            >
              {t("copies.add")}
            </button>
          }
        />
      </div>
      <ul className="rounded-xl border border-border bg-surface">
        {book.copies.map((copy) => (
          <CopyRow key={copy.id} book={book} copy={copy} />
        ))}
      </ul>
    </section>
  );
}

function CopyRow({ book, copy }: { book: BookDetail; copy: CopyDetail }) {
  const { t } = useTranslation(["books", "series"]);
  const format = useFormat();
  const place = copy.location ? (
    <StatusLine icon="location">{formatPath(copy.location.path)}</StatusLine>
  ) : (
    t("copies.noLocation")
  );
  let lent = null;
  if (copy.loan) {
    const loan = {
      name: copy.loan.contactName,
      date: format.date(fromIsoDate(copy.loan.startedOn)),
    };
    lent = (
      <StatusLine icon="lent" label={t("copies.lentTo", loan)}>
        {t("copies.since", loan)}
      </StatusLine>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-border border-t px-3.5 py-3 first:border-t-0 md:px-4 md:py-3.5">
      <FormatIcon
        format="print"
        size={22}
        strokeWidth={1.75}
        className="text-ink-muted"
      />
      <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
        <span className="font-semibold text-[15px] leading-5 md:text-sm">
          {copy.format ? t(`copies.formats.${copy.format}`) : t("copies.copy")}
        </span>
        <span
          className={cn(
            "text-[13px] leading-[18px]",
            lent
              ? "font-medium text-lent md:font-normal md:text-ink-muted"
              : "text-ink-muted",
          )}
        >
          <span className={cn(lent && "hidden md:inline")}>{place}</span>
          {lent && <span className="md:hidden">{lent}</span>}
        </span>
      </div>
      <span
        className={cn(
          "hidden rounded-full px-2.5 py-0.5 font-medium text-xs leading-[18px] md:inline",
          lent ? "bg-lent-tint text-lent" : "bg-accent-tint-light text-accent",
        )}
      >
        {lent || t("copies.onShelf")}
      </span>
      <div className="flex gap-2">
        <CopyLoanActions book={book} copy={copy} />
        {!copy.loan && (
          <>
            <MoveCopyDialog
              book={book}
              copy={copy}
              trigger={
                <Button variant="secondary" className={rowButton}>
                  {t("copies.move")}
                </Button>
              }
            />
            <RemoveCopyDialog
              book={book}
              copy={copy}
              trigger={
                <Button variant="secondary" className={rowButton}>
                  {t("copies.remove")}
                </Button>
              }
            />
          </>
        )}
      </div>
    </li>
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
