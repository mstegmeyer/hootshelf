import { finishEstimate, fromIsoDate } from "@hootshelf/core";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpenCheck, Plus } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button, buttonVariants } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { useErrorMessage } from "../../lib/use-error-message";
import { useToday } from "../../lib/use-today";
import { ListenButton } from "../audiobooks/listen-button";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { travelTo } from "../books/travelling-cover";
import { ReadButton } from "../reader/read-button";
import { useDropClearing } from "../reading/clear-status";
import { CurrentPlace } from "../reading/current-place";
import { awaitMoves } from "../reading/open-moves";
import { PlaceNotSaved } from "../reading/place-saver";
import { ProgressDialog } from "../reading/progress-dialog";
import {
  type ReadingItem,
  refreshReading,
  wantQuery,
} from "../reading/queries";
import { useFinish } from "../reading/use-finish";
import { useLogged } from "../reading/use-logged";

const big = "h-[52px] px-6 text-base";
const onWhite = "bg-white text-pine hover:bg-white/90 hover:text-pine";
const heroGrid =
  "grid max-w-[1060px] grid-cols-[112px_minmax(0,1fr)] items-start gap-x-[18px] gap-y-5 @[640px]:grid-cols-[180px_minmax(0,1fr)] @[640px]:items-end @[640px]:gap-x-9 @[900px]:grid-cols-[232px_minmax(0,1fr)] @[900px]:gap-x-11";
const heroTitle =
  "font-serif font-[540] text-[32px] leading-[1.08] tracking-[-0.02em] [overflow-wrap:anywhere] @[640px]:text-[clamp(38px,5cqw,60px)]";
const coverShadow =
  "w-full shadow-[0_2px_4px_rgb(0_0_0/.3),0_30px_50px_-18px_rgb(0_0_0/.6)]";

/** The book on the stage, with what is done with it while reading. */
export function Hero({
  item,
  onFinish,
  moving,
  others,
}: {
  item: ReadingItem;
  onFinish: () => void;
  /** The cover that changes places with another one just now. */
  moving: boolean;
  others: ReactNode;
}) {
  const { t } = useTranslation(["today", "reading", "reader"]);
  const { book } = item;
  const finish = useFinish();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const logged = useLogged(book.id, item);
  // Which book's dialog is open: one that takes this one's place closes it.
  const [logging, setLogging] = useState<string>();
  const logButton = useRef<HTMLButtonElement>(null);
  const isFinishing = finish.isPending && finish.variables.book.id === book.id;

  return (
    <>
      <div className={heroGrid}>
        <Link
          to="/books/$bookId"
          params={{ bookId: book.id }}
          aria-label={book.title}
          onClick={(event) => travelTo(book.id, event.currentTarget)}
          className="@[640px]:row-span-2 block"
          style={
            moving
              ? {
                  viewTransitionName: `stage-${book.id}`,
                  viewTransitionClass: "stage-cover",
                }
              : undefined
          }
        >
          <BookCover
            key={book.id}
            id={book.id}
            title={book.title}
            authors={book.authors}
            imageUrl={book.coverUrl}
            smallUrl={book.thumbnailUrl}
            size="grid"
            travels
            className={coverShadow}
          />
        </Link>
        <div className="min-w-0 self-center @[640px]:self-end">
          <h1 className={heroTitle}>{book.title}</h1>
          <p className="mt-2 text-base text-ink-muted @[640px]:text-lg">
            {book.authors.join(", ")}
          </p>
          {!item.inLibrary && (
            <p className="mt-2 inline-block rounded-round bg-chip px-3 py-0.5 text-sm">
              {item.borrowedFrom
                ? t("reading:borrowedFrom", { name: item.borrowedFrom })
                : t("reading:notInLibrary")}
            </p>
          )}
        </div>
        <div className="col-span-2 min-w-0 @[640px]:col-span-1 @[640px]:col-start-2">
          <div key={book.id} className="max-w-[620px]">
            <CurrentPlace
              book={book}
              readingId={item.id}
              page={item.page}
              time={item.time}
            />
            <Pace item={item} page={logged.page} time={logged.time} />
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {book.audiobookFileId && (
              <ListenButton
                key={book.id}
                book={{
                  id: book.id,
                  title: book.title,
                  authors: book.authors,
                  coverUrl: book.coverUrl,
                }}
                fileId={book.audiobookFileId}
                className={cn(big, onWhite)}
              />
            )}
            {book.epubFileId && (
              <ReadButton
                fileId={book.epubFileId}
                label={t("reader:continue")}
                variant={book.audiobookFileId ? "secondary" : "primary"}
                className={cn(big, !book.audiobookFileId && onWhite)}
              />
            )}
            <Button
              ref={logButton}
              variant="glass"
              size="big"
              onClick={() => setLogging(book.id)}
            >
              <Plus aria-hidden size={18} />
              {book.audiobookOnly
                ? t("reading:book.updateProgress")
                : t("logPages")}
            </Button>
            <Button
              variant="glass"
              size="big"
              pending={isFinishing}
              blocked={finish.isPending}
              onClick={() => {
                onFinish();
                finish.mutate(
                  { book, before: { status: "reading" } },
                  {
                    onError: (error) => {
                      if (error instanceof PlaceNotSaved) return;
                      toast({ message: errorMessage(error), tone: "error" });
                    },
                  },
                );
              }}
            >
              <BookOpenCheck aria-hidden size={18} />
              {t("finished")}
            </Button>
          </div>
        </div>
      </div>
      {logging === book.id && (
        <ProgressDialog
          book={book}
          page={logged.page}
          time={logged.time}
          timeOnly={book.audiobookOnly}
          onClose={() => setLogging(undefined)}
          closeFocus={() => logButton.current ?? document.body}
        />
      )}
      {others}
    </>
  );
}

function Pace({
  item: { book, startedOn },
  page,
  time,
}: {
  item: ReadingItem;
  page: number | null;
  time: number | null;
}) {
  const { t } = useTranslation("today");
  const format = useFormat();
  const today = useToday();
  const inTime = book.audiobookOnly || time !== null;
  const pace = finishEstimate({
    startedOn,
    today,
    reached: (inTime ? time : page) ?? 0,
    total: inTime ? book.duration : book.pageCount,
    unit: inTime ? 60_000 : 1,
  });
  if (!pace) return null;
  const date = format.dayMonth(fromIsoDate(pace.finishOn));
  return (
    <p className="mt-2 text-[17px] text-ink-muted">
      {pace.perDay === null
        ? t("pace.plain", { date })
        : inTime
          ? t("pace.time", { time: format.length(pace.perDay), date })
          : t("pace.pages", {
              count: pace.perDay,
              value: format.number(pace.perDay),
              date,
            })}
    </p>
  );
}

/** The stage while no book is open: what to start with. */
export function NothingOpen({ onStart }: { onStart: (id: string) => void }) {
  const { t } = useTranslation("today");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const today = useToday();
  const dropClearing = useDropClearing();
  const { has } = useHeld();
  const want = useInfiniteQuery(wantQuery("within"));
  const [starting, setStarting] = useState<string>();
  const items = (want.data?.pages[0]?.items ?? [])
    .filter(({ book }) => !has(heldBook(book.id)))
    .slice(0, 3);

  const start = async (bookId: string) => {
    setStarting(bookId);
    try {
      dropClearing(bookId);
      await awaitMoves(bookId);
      await unwrap(
        api.reading.books[":bookId"].$put({
          param: { bookId },
          json: { status: "reading", date: today },
        }),
      );
      onStart(bookId);
      await refreshReading(queryClient);
    } catch (error) {
      toast({ message: errorMessage(error as Error), tone: "error" });
    }
    setStarting(undefined);
  };

  return (
    <div className="max-w-[620px]">
      <h1 className={heroTitle}>{t("none.title")}</h1>
      <p className="mt-2 text-ink-muted text-lg">{t("none.text")}</p>
      {want.isError && (
        <QueryError error={want.error} onRetry={() => void want.refetch()} />
      )}
      <ul className="mt-6 flex flex-col gap-3">
        {items.map(({ id, book }) => (
          <li key={id} className="flex items-center gap-4">
            <BookCover
              id={book.id}
              title={book.title}
              authors={book.authors}
              imageUrl={book.thumbnailUrl}
              size="spine"
            />
            <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
              {book.title}
            </span>
            <Button
              variant="glass"
              aria-label={`${t("start")}: ${book.title}`}
              pending={starting === book.id}
              blocked={starting !== undefined}
              onClick={() => void start(book.id)}
            >
              {t("start")}
            </Button>
          </li>
        ))}
      </ul>
      <Link
        to="/library"
        className={cn(buttonVariants({ size: "big" }), onWhite, "mt-6")}
      >
        {t("none.choose")}
      </Link>
    </div>
  );
}
