import { audiobookOnly } from "@hootshelf/core";
import { Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import {
  type ComponentProps,
  Fragment,
  type MouseEvent,
  type Ref,
  useRef,
  useState,
} from "react";
import { Trans, useTranslation } from "react-i18next";
import { AccountMenu } from "../../components/shell/account-menu";
import { Stage } from "../../components/shell/stage";
import { buttonVariants } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { HeldRow } from "../../components/ui/held-row";
import { wayTo } from "../../lib/came-from";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { audiobookOf } from "../audiobooks/queries";
import type { LibraryItem } from "../library/queries";
import { lastLibraryFilters } from "../library/return-to-library";
import { statusKey } from "../reading/clear-status";
import { CurrentPlace } from "../reading/current-place";
import { HouseholdFaces } from "../reading/household-faces";
import { PlaceNotSaved } from "../reading/place-saver";
import { StatusButton } from "../reading/status-button";
import { StatusLine } from "../reading/status-line";
import { useBookStatus } from "../reading/use-book-status";
import { BookCover } from "./book-cover";
import { CoverLoading, FactsLoading, TitleLoading } from "./book-page-loading";
import { CoverChoice } from "./cover-choice";
import { CoverButton } from "./cover-picker";
import { FormatIcon } from "./format-icon";
import { HeadActions } from "./head-actions";
import { PlaceLine } from "./place-line";
import type { BookDetail } from "./queries";

type Actions = Omit<
  ComponentProps<typeof HeadActions>,
  "book" | "status" | "isGoing" | "onChooseCover"
>;

/**
 * The head of a book's page in the colour of its cover: what the book is,
 * where it stands, your status and the next thing to do.
 */
export function BookHead({
  bookId,
  titleRef,
  book,
  shown,
  isGoing,
  ...actions
}: Actions & {
  bookId: string;
  titleRef: Ref<HTMLHeadingElement>;
  book: BookDetail | undefined;
  /** The book, or what a list has shown of it while its details load. */
  shown: BookDetail | LibraryItem | undefined;
  /** It is about to leave the library, so nothing of it can be changed. */
  isGoing: boolean;
}) {
  const { t } = useTranslation(["books", "series"]);
  const coverPlace = useRef<HTMLDivElement>(null);
  /** The book whose choice of covers is open: this page also shows others. */
  const [choosing, setChoosing] = useState<string | null>(null);

  return (
    <Stage className="flex flex-col gap-5 md:gap-6">
      <div className="flex items-center justify-between gap-3">
        <WayBack bookId={bookId} />
        <span className="md:hidden">
          <AccountMenu variant="avatar" />
        </span>
      </div>
      <div className="grid grid-cols-[112px_minmax(0,1fr)] items-start gap-x-4 gap-y-4 md:grid-cols-[232px_minmax(0,1fr)] md:gap-x-9">
        <div ref={coverPlace} inert={isGoing} className="md:row-span-2">
          {shown ? (
            <CoverButton
              onClick={() => setChoosing(bookId)}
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
                // Clear of the pencil, where there is no picture.
                className="pb-11 md:pb-14"
                imageUrl={shown.coverUrl}
                smallUrl={shown.thumbnailUrl}
                size="page"
              />
            </CoverButton>
          ) : (
            <CoverLoading />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5 break-words md:gap-2.5">
          {shown ? (
            <h1
              ref={titleRef}
              tabIndex={-1}
              className="font-semibold font-serif text-[28px] leading-8 outline-none [overflow-wrap:anywhere] md:text-[clamp(38px,5cqw,56px)] md:leading-[1.08]"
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
          {shown && (
            <p className="text-base leading-6 [overflow-wrap:anywhere] md:text-[19px]">
              <Names names={shown.authors} search={(name) => ({ q: name })} />
            </p>
          )}
          {book && book.narrators.length > 0 && (
            <p className="text-ink-muted text-sm leading-5 [overflow-wrap:anywhere]">
              {t("page.readBy")}{" "}
              <Names
                names={book.narrators}
                search={(narrator) => ({ narrator })}
              />
            </p>
          )}
          {book?.series && (
            <p className="text-ink-muted text-sm leading-5">
              <Trans
                ns="series"
                i18nKey={book.series.position !== null ? "bookOf" : "partOf"}
                values={{
                  position: book.series.position,
                  name: book.series.name,
                }}
                components={{
                  1: (
                    <Link
                      to="/library"
                      search={{ series: book.series.id }}
                      className="font-medium text-ink underline underline-offset-2"
                    />
                  ),
                }}
              />
            </p>
          )}
          {book && <HouseholdFaces bookId={book.id} />}
        </div>
        <div className="col-span-2 flex min-w-0 flex-col gap-4 md:col-span-1 md:col-start-2">
          {book ? (
            <Yours
              key={book.id}
              book={book}
              isGoing={isGoing}
              onChooseCover={() => setChoosing(bookId)}
              {...actions}
            />
          ) : (
            <FactsLoading />
          )}
        </div>
      </div>
      {book && choosing === book.id && (
        <CoverChoice
          key={book.id}
          book={book}
          anchor={coverPlace}
          onClose={() => setChoosing(null)}
        />
      )}
    </Stage>
  );
}

/** Your status, the line about it, your place and the buttons. */
function Yours({
  book,
  isGoing,
  ...actions
}: Actions & {
  book: BookDetail;
  isGoing: boolean;
  onChooseCover: () => void;
}) {
  const { t } = useTranslation(["books", "reading"]);
  const format = useFormat();
  const errorMessage = useErrorMessage();
  const status = useBookStatus(book);
  const { data, current, shown, failure, button, row } = status;
  const length = book.duration ? format.length(book.duration) : null;

  const facts = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm leading-5">
      {data && <StatusButton book={book} status={status} />}
      <PlaceLine book={book} />
      {data?.borrowedFrom && (
        <span>{t("reading:borrowedFrom", { name: data.borrowedFrom })}</span>
      )}
      {book.pageCount ? (
        <span>{t("page.pages", { count: book.pageCount })}</span>
      ) : null}
      {length && (
        <span
          role="img"
          aria-label={t("page.length", { length })}
          title={t("page.length", { length })}
          className="inline-flex items-center gap-1"
        >
          <FormatIcon format="audiobook" size={14} />
          {length}
        </span>
      )}
      {book.publishedYear && <span>{book.publishedYear}</span>}
      {book.language && <span>{format.language(book.language)}</span>}
    </div>
  );

  const place = shown?.status === "reading" && (
    <div className="max-w-[620px]">
      {/* What another one was moved to is not where this one stands. */}
      <CurrentPlace
        key={shown.id}
        readingId={shown.id}
        book={{
          ...book,
          audiobookOnly: audiobookOnly(book),
          audiobookFileId: audiobookOf(book)?.id ?? null,
        }}
        page={shown.page}
        time={shown.time}
        isWaiting={status.isMenuOpen}
      />
    </div>
  );
  const line = (
    <>
      <StatusLine bookId={book.id} status={status} />
      {place}
    </>
  );

  return (
    <>
      {facts}
      <div ref={row} className="contents">
        {current ? (
          <HeldRow
            as="div"
            held={statusKey(current)}
            label={t("reading:book.cleared")}
            // Not one of the statuses, which the next Enter would set.
            focusAfter={() => button.current}
            className="flex flex-col gap-3 empty:hidden"
            slimClassName="rounded-control bg-chip px-3.5 py-2"
          >
            {line}
          </HeldRow>
        ) : (
          line
        )}
      </div>
      <FormError>
        {failure && !(failure instanceof PlaceNotSaved)
          ? errorMessage(failure)
          : undefined}
      </FormError>
      {data ? (
        <HeadActions
          book={book}
          status={status}
          isGoing={isGoing}
          {...actions}
        />
      ) : (
        <span aria-hidden className="h-[52px]" />
      )}
    </>
  );
}

function Names({
  names,
  search,
}: {
  names: string[];
  search: (name: string) => { q: string } | { narrator: string };
}) {
  return names.map((name, index) => (
    <Fragment key={name}>
      {index > 0 && ", "}
      <Link
        to="/library"
        search={search(name)}
        className="font-medium text-ink underline-offset-2 hover:underline"
      >
        {name}
      </Link>
    </Fragment>
  ));
}

/** Named after where the person came from, and back in the history to it. */
function WayBack({ bookId }: { bookId: string }) {
  const { t } = useTranslation(["common", "people"]);
  const router = useRouter();
  const way = wayTo(bookId, router.state.location.state.__TSR_index);
  const words = {
    library: t("nav.library"),
    today: t("nav.today"),
    journal: t("nav.journal"),
    people: t("people:title"),
  };
  const back = (event: MouseEvent) => {
    // A press that opens it elsewhere stays the browser's.
    if (!way || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    router.history.go(-way.steps);
  };
  return (
    <Link
      {...(way && way.area !== "library"
        ? { to: way.path }
        : { to: "/library", search: lastLibraryFilters() })}
      onClick={back}
      className={cn(buttonVariants({ variant: "glass", size: "small" }))}
    >
      <ArrowLeft aria-hidden size={16} />
      {words[way?.area ?? "library"]}
    </Link>
  );
}
