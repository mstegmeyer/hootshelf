import { clock, fromIsoDate, todayIso } from "@hootshelf/core";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { LoadMore } from "../../components/ui/load-more";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { whileHere } from "../../lib/page-left";
import { useErrorMessage } from "../../lib/use-error-message";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { travelTo } from "../books/travelling-cover";
import { useDropClearing, useIsCleared } from "../reading/clear-status";
import { awaitMoves } from "../reading/open-moves";
import { abandonedQuery, refreshReading } from "../reading/queries";
import { Stars } from "../reading/review";

/** Why a book was not started, for a message about it. */
export function useStartRefusal() {
  const { t } = useTranslation("journal");
  const errorMessage = useErrorMessage();
  return (error: Error, title: string) =>
    error instanceof ApiError && error.code === "reading_changed"
      ? t("want.changed", { title })
      : errorMessage(error);
}

/** The books you stopped; not asked for on the journal of somebody else. */
export function useStopped(isOwn: boolean) {
  const list = useInfiniteQuery({ ...abandonedQuery, enabled: isOwn });
  const isCleared = useIsCleared();
  const { has } = useHeld();
  const pages = (isOwn && list.data?.pages) || [];
  const all = pages.flatMap((page) => page.items);
  const items = all.filter(
    ({ id, book, borrowedFrom }) =>
      !isCleared({ id, status: "abandoned" }) &&
      (borrowedFrom !== null || !has(heldBook(book.id))),
  );
  const count = (pages[0]?.total ?? 0) - (all.length - items.length);
  return { list, items, count };
}

export function StoppedList({
  stopped: { list, items },
}: {
  stopped: ReturnType<typeof useStopped>;
}) {
  const { t } = useTranslation(["journal", "reading", "common"]);
  const format = useFormat();
  const queryClient = useQueryClient();
  const toast = useToast();
  const refusal = useStartRefusal();
  const dropClearing = useDropClearing();

  // Where the row stood whose button is about to go with it.
  const box = useRef<HTMLDivElement>(null);
  const leaving = useRef<number>(undefined);
  const order = items.map((item) => item.id).join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the rows changed
  useLayoutEffect(() => {
    const at = leaving.current;
    if (at === undefined) return;
    leaving.current = undefined;
    if (document.activeElement !== document.body) return;
    const next = box.current?.querySelectorAll<HTMLElement>("li button")[at];
    const heading = document.querySelector("h1");
    if (!next && heading) heading.tabIndex = -1;
    (next ?? heading)?.focus();
  }, [order]);

  const resume = useMutation({
    mutationFn: async (stopped: {
      readingId: string;
      bookId: string;
      title: string;
    }) => {
      const { readingId, bookId, title } = stopped;
      await whileHere(awaitMoves(bookId));
      dropClearing(bookId);
      await unwrap(
        api.reading.books[":bookId"].$put({
          param: { bookId },
          json: {
            status: "reading",
            date: todayIso(),
            ifCurrent: { id: readingId, status: "abandoned" },
          },
        }),
      );
      await refreshReading(queryClient);
      toast({ message: t("want.started", { title }) });
    },
    onError: (error, { title }) => {
      leaving.current = undefined;
      toast({ message: refusal(error, title), tone: "error" });
      void refreshReading(queryClient);
    },
  });

  if (list.isError && !list.data) {
    return (
      <QueryError error={list.error} onRetry={() => void list.refetch()} />
    );
  }
  if (!list.data) return null;
  return (
    <div ref={box} className="mt-6">
      {items.length === 0 && (
        <p className="text-ink-muted">{t("lists.nothingStopped")}</p>
      )}
      <ul
        aria-label={t("lists.stopped")}
        className="flex flex-col"
        hidden={items.length === 0}
      >
        {items.map(({ id, book, page, time, endedOn, rating, note }, at) => (
          <li
            key={id}
            className="flex flex-wrap items-start gap-x-4 gap-y-2 border-border border-b py-3"
          >
            <BookCover
              id={book.id}
              title={book.title}
              authors={book.authors}
              imageUrl={book.thumbnailUrl}
              size="small"
              travels
            />
            <div className="min-w-0 flex-1 basis-40">
              <Link
                to="/books/$bookId"
                params={{ bookId: book.id }}
                onClick={(event) =>
                  travelTo(
                    book.id,
                    event.currentTarget.closest("li") as Element,
                  )
                }
                className="font-semibold text-ink no-underline hover:underline"
              >
                {book.title}
              </Link>
              <p className="text-ink-muted text-sm">
                {[
                  time !== null
                    ? t("lists.atTime", { time: clock(time) })
                    : page !== null && t("lists.onPage", { page }),
                  endedOn && format.date(fromIsoDate(endedOn)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {rating !== null && <Stars rating={rating} size={14} />}
              {note && <p className="font-serif text-sm">{note}</p>}
            </div>
            <Button
              variant="secondary"
              size="small"
              aria-label={t("common:action.about", {
                word: t("want.resume"),
                about: book.title,
              })}
              pending={resume.isPending && resume.variables.bookId === book.id}
              blocked={resume.isPending}
              onClick={() => {
                leaving.current = at;
                resume.mutate({
                  readingId: id,
                  bookId: book.id,
                  title: book.title,
                });
              }}
            >
              {t("want.resume")}
            </Button>
          </li>
        ))}
      </ul>
      <LoadMore list={list}>{t("reading:loadMore")}</LoadMore>
    </div>
  );
}
