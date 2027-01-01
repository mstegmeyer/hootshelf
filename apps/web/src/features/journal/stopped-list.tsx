import { clock, fromIsoDate, todayIso } from "@hootshelf/core";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { LoadMore } from "../../components/ui/load-more";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { whileHere } from "../../lib/page-left";
import { useErrorMessage } from "../../lib/use-error-message";
import { BookCover } from "../books/book-cover";
import { travelTo } from "../books/travelling-cover";
import { useDropClearing, useIsCleared } from "../reading/clear-status";
import { awaitMoves } from "../reading/open-moves";
import { abandonedQuery, refreshReading } from "../reading/queries";
import { Stars } from "../reading/review";

/** The books you stopped; not asked for on the journal of somebody else. */
export function useStopped(isOwn: boolean) {
  const list = useInfiniteQuery({ ...abandonedQuery, enabled: isOwn });
  const isCleared = useIsCleared();
  const pages = (isOwn && list.data?.pages) || [];
  const all = pages.flatMap((page) => page.items);
  const items = all.filter(({ id }) => !isCleared({ id, status: "abandoned" }));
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
  const errorMessage = useErrorMessage();
  const dropClearing = useDropClearing();
  const resume = useMutation({
    mutationFn: async ({ id, title }: { id: string; title: string }) => {
      await whileHere(awaitMoves(id));
      dropClearing(id);
      await unwrap(
        api.reading.books[":bookId"].$put({
          param: { bookId: id },
          json: { status: "reading", date: todayIso() },
        }),
      );
      await refreshReading(queryClient);
      toast({ message: t("want.started", { title }) });
    },
    onError: (error) => toast({ message: errorMessage(error), tone: "error" }),
  });

  if (list.isError && !list.data) {
    return (
      <QueryError error={list.error} onRetry={() => void list.refetch()} />
    );
  }
  if (!list.data) return null;
  if (items.length === 0) {
    return <p className="mt-6 text-ink-muted">{t("lists.nothingStopped")}</p>;
  }
  return (
    <div className="mt-6">
      <ul aria-label={t("lists.stopped")} className="flex flex-col">
        {items.map(({ id, book, page, time, endedOn, rating, note }) => (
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
              pending={resume.isPending && resume.variables.id === book.id}
              blocked={resume.isPending}
              onClick={() => resume.mutate({ id: book.id, title: book.title })}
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
