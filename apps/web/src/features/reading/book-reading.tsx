import { fromIsoDate, reachedPercent } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PlainButton } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import type { BookDetail } from "../books/queries";
import { sectionTitle } from "../books/section-title";
import { useEditRead } from "../finish/finish-provider";
import { BuyLink } from "./buy-link";
import { useIsCleared } from "./clear-status";
import { ProgressBar } from "./progress-bar";
import { type MyReading, myReadingQuery } from "./queries";
import { type ReachedTranslate, reachedText } from "./reached-text";
import { useLogged } from "./use-logged";
import { YourReview } from "./your-review";

/**
 * What is long about your reading: a finished book's rating and note, how far
 * a stopped one got, and earlier read-throughs. The head has the rest.
 */
export function YourReading({ book }: { book: BookDetail }) {
  const { t } = useTranslation("reading");
  const { data, error, refetch } = useQuery(myReadingQuery(book.id));
  const isCleared = useIsCleared();
  if (!data) {
    return error && <QueryError error={error} onRetry={() => void refetch()} />;
  }
  const { current, earlier, onWishlist } = data;
  if (!current || isCleared(current)) return null;
  const isOver = current.status === "read" || current.status === "abandoned";
  if (!isOver && earlier.length === 0 && !onWishlist) return null;

  return (
    <section
      aria-labelledby="your-reading-title"
      className="flex flex-col gap-3"
    >
      <h2 id="your-reading-title" className={sectionTitle}>
        {t("book.title")}
      </h2>
      {current.status === "read" && (
        <YourReview book={book} current={current} />
      )}
      {current.status === "abandoned" && (
        <Reached
          bookId={book.id}
          page={current.page}
          time={current.time}
          pageCount={book.pageCount}
          duration={book.duration}
        />
      )}
      {onWishlist && <BuyLink book={book} />}
      <History book={book} earlier={earlier} />
    </section>
  );
}

/** The reading texts of `reachedText`, from the reading namespace. */
export function placeTranslate(t: TFunction<"reading">): ReachedTranslate {
  return (key, values) => t(key, values);
}

function Reached({
  bookId,
  pageCount,
  duration,
  ...listed
}: {
  bookId: string;
  page: number | null;
  time: number | null;
  pageCount: number | null;
  duration: number | null;
}) {
  const { t } = useTranslation("reading");
  const { page, time } = useLogged(bookId, listed);
  const reached = { page, time, pageCount, duration };
  const place = reachedText(reached, placeTranslate(t));
  if (place === null) {
    return (
      <p className="text-[13px] text-ink-muted leading-5">
        {t("book.noProgress")}
      </p>
    );
  }
  const value = reachedPercent({ page, time }, { pageCount, duration });
  if (value === null) {
    return <p className="font-semibold text-[15px] leading-[22px]">{place}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-semibold text-[15px] leading-[22px]">
          {place}
        </span>
        <span className="text-ink-muted text-sm leading-5">
          {t("percent", { percent: value })}
        </span>
      </div>
      <ProgressBar value={value} />
    </div>
  );
}

function History({
  book,
  earlier,
}: {
  book: { id: string; title: string };
  earlier: MyReading["earlier"];
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const { edit, opening } = useEditRead();
  const last = earlier.find((r) => r.endedOn)?.endedOn;
  if (earlier.length === 0) return null;
  return (
    <div className="flex flex-col items-start gap-1 text-[13px] text-ink-muted leading-5">
      <p>
        {t("book.history", { count: earlier.length })}
        {last &&
          t("book.historyFinished", {
            month: format.monthYear(fromIsoDate(last)),
          })}
      </p>
      <ul>
        {earlier.map(({ id, status, endedOn }) => {
          const date = endedOn && format.date(fromIsoDate(endedOn));
          return (
            <li key={id}>
              <PlainButton
                pending={opening === id}
                onClick={() =>
                  edit({
                    book: { id: book.id, title: book.title },
                    readingId: id,
                  })
                }
                className="min-h-7 cursor-pointer underline underline-offset-2 hover:text-ink touch:min-h-11"
              >
                {!date
                  ? t("book.finishedUndated")
                  : status === "abandoned"
                    ? t("book.stoppedOn", { date })
                    : t("book.finishedOn", { date })}
              </PlainButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
