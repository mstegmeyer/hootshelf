import { fromIsoDate } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Headphones } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { leaves } from "../../components/ui/leaves";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { sessionQuery } from "../../lib/session";
import { Spine } from "../books/spine";
import { useEditRead } from "../finish/finish-provider";
import { EditButton } from "../reading/edit-button";
import { BookRow } from "../statistics/book-row";
import type { FinishedRead, Journal } from "./queries";
import { useCounted } from "./use-counted";
import { type Kind, kindOf, listenedAmount, readsByMonth } from "./year";

const scale = 1.12;
/** After so many books the rest come in together. */
const mostSteps = 24;
const stepMs = 26;
const glides = "motion-safe:scroll-smooth";

type Months = {
  /** The reads to show; without them the board stands there empty. */
  reads: FinishedRead[];
  /** Missing until they are known. */
  journal: Journal | undefined;
  kind: Kind | undefined;
};

const monthOf = (year: number, month: number) => new Date(year, month - 1);

/** The pages and hours of a month, each in its line whether there are some or not. */
function MonthFigures({ pages, time }: { pages: number; time: number }) {
  const { t } = useTranslation(["journal", "statistics", "common"]);
  const format = useFormat();
  const [countedPages = 0, countedTime = 0] = useCounted([pages, time]);
  const heard = (ms: number) => {
    const amount = listenedAmount(ms);
    if (!amount) return "";
    return amount.unit === "minutes"
      ? t("common:duration.minutes", { minutes: amount.value })
      : `${format.number(amount.value)} ${t("common:time.hoursUnit")}`;
  };
  return (
    <>
      <span className="block min-h-[19px]">
        {pages > 0 && (
          <>
            <span aria-hidden>{format.number(countedPages)}</span>
            <span className="sr-only">
              {t("statistics:read.pages", {
                count: pages,
                value: format.number(pages),
              })}
            </span>
          </>
        )}
      </span>
      <span className="flex min-h-[19px] items-center justify-center gap-1 whitespace-nowrap">
        {heard(countedTime) && (
          <>
            <Headphones aria-hidden size={14} />
            <span aria-hidden>{heard(countedTime)}</span>
            <span className="sr-only">
              {t("shelf.listened", { length: heard(time) })}
            </span>
          </>
        )}
      </span>
    </>
  );
}

/** What a screen reader and the tooltip say of a book whose title is cut. */
function useReadName(namesReader: boolean) {
  const { t } = useTranslation(["journal", "library", "statistics"]);
  const { dayMonth } = useFormat();
  return ({ book, format, rating, endedOn, user }: FinishedRead) =>
    [
      book.title,
      ...book.authors,
      ...(format ? [t(`library:format.${format}`)] : []),
      ...(rating ? [t("shelf.rated", { count: rating })] : []),
      dayMonth(fromIsoDate(endedOn)),
      ...(namesReader
        ? [t("statistics:finished.readBy", { name: user.name })]
        : []),
    ].join(", ");
}

/**
 * The books finished in a year, side by side on one board and each as thick as
 * it is. It scrolls by itself where the year is wider than the page.
 */
export function YearShelf({
  reads,
  journal,
  kind,
  year,
  runningMonth,
  onOpenMonth,
}: Months & {
  year: number;
  /** The month to start at, 1 to 12, in the running year. */
  runningMonth: number | undefined;
  onOpenMonth: (month: number) => void;
}) {
  const { t } = useTranslation("statistics");
  const format = useFormat();
  const nameOf = useReadName(journal?.userId === undefined);
  const scroller = useRef<HTMLOListElement>(null);
  const shown = journal && `${journal.userId} ${journal.year}`;

  // The books drop in on the first shelf. Those of another year or person are
  // there at once, while the old ones fade away over them.
  const [first, setFirst] = useState(shown);
  const [isFirst, setIsFirst] = useState(true);
  if (!first && shown) setFirst(shown);
  if (isFirst && first && first !== shown) setIsFirst(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: every shelf starts there
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const at = runningMonth && box.children[runningMonth - 1];
    const end = at instanceof HTMLElement ? at.offsetLeft + at.offsetWidth : 0;
    box.scrollTo({ left: end - box.clientWidth, behavior: "instant" });
  }, [shown]);

  useEffect(() => {
    const box = scroller.current;
    if (!box || !kind) return;
    const { left, right } = box.getBoundingClientRect();
    const chosen = [...box.querySelectorAll(`[data-kind="${kind}"]`)].map(
      (book) => book.getBoundingClientRect(),
    );
    const isInView = chosen.some(
      (book) => book.left >= left && book.right <= right,
    );
    const [next] = chosen;
    if (!next || isInView) return;
    // Only for this one: the way back to the shelf has to find its place at once.
    box.classList.add(glides);
    box.scrollBy({ left: next.left - left - 40 });
    box.classList.remove(glides);
  }, [kind]);

  let step = 0;
  // A year without books needs no room for them, which would look like a hole.
  const isEmpty = journal !== undefined && reads.length === 0;
  return (
    <ol
      ref={scroller}
      className="relative -mx-4 flex scroll-px-10 overflow-x-auto overflow-y-hidden px-4 pt-6 [scrollbar-width:thin] touch:[scrollbar-width:none] md:mx-0 md:px-0"
    >
      {readsByMonth(reads).map(({ month, reads }) => {
        const name = format.month(monthOf(year, month));
        const label = (
          <span className="block font-[640] text-ink">
            {format.month(monthOf(year, month), "short")}
          </span>
        );
        return (
          <li
            key={month}
            className="group/month flex min-w-max flex-[1_1_auto] flex-col text-center"
          >
            <div
              className="relative flex items-end justify-center px-[7px]"
              style={{ height: isEmpty ? 20 : 210 * scale }}
            >
              {reads.length > 0 && (
                <ul
                  key={shown}
                  ref={leaves}
                  aria-label={name}
                  className={cn(
                    "flex items-end justify-center gap-0.5 data-leaving:absolute data-leaving:animate-scrim-out",
                    !isFirst && "animate-scrim-in",
                  )}
                >
                  {reads.map((read) => {
                    const isChosen = kind === kindOf(read);
                    const title = nameOf(read);
                    step += 1;
                    return (
                      <li
                        key={read.readingId}
                        className={cn(isFirst && "animate-stand")}
                        style={{
                          animationDelay: `${Math.min(step, mostSteps) * stepMs}ms`,
                        }}
                      >
                        <Link
                          to="/books/$bookId"
                          params={{ bookId: read.book.id }}
                          aria-label={title}
                          title={title}
                          data-kind={kindOf(read)}
                          className={cn(
                            "group/book block no-underline outline-none transition-[translate] duration-(--d-snap) ease-snap",
                            isChosen && "-translate-y-1.5",
                          )}
                        >
                          <Spine
                            book={read.book}
                            kind={read.format}
                            rating={read.rating}
                            dimmed={kind !== undefined && !isChosen}
                            scale={scale}
                          />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {/* Under the next month's by a hair, which leaves no seam. */}
            <div className="-mr-px h-2.5 group-last/month:mr-0 bg-linear-to-b from-plank to-plank-shade group-first/month:rounded-l-sm group-last/month:rounded-r-sm forced-colors:border-y forced-colors:group-first/month:border-l forced-colors:group-last/month:border-r" />
            <div className="sticky inset-x-0 mx-auto w-max min-w-10 px-1.5 pt-[11px] text-ink-muted text-sm leading-[19px] tabular-nums">
              {reads.length > 0 ? (
                <button
                  type="button"
                  aria-label={t("charts.monthBooks", {
                    month: name,
                    count: reads.length,
                  })}
                  onClick={() => onOpenMonth(month)}
                  // The figures below it are part of what can be pressed.
                  className="w-full cursor-pointer rounded after:absolute after:inset-0 hover:underline hover:underline-offset-2"
                >
                  {label}
                </button>
              ) : (
                label
              )}
              <MonthFigures
                pages={journal?.statistics.pagesPerMonth[month - 1] ?? 0}
                time={journal?.statistics.timePerMonth[month - 1] ?? 0}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** The same as rows: of the chosen type only, since here nothing stands in a place. */
export function YearList({
  reads,
  journal,
  kind,
  year,
}: Months & { year: number }) {
  const format = useFormat();
  const { t } = useTranslation("reading");
  const { data: session } = useQuery(sessionQuery);
  const { edit, opening } = useEditRead();
  const chosen = kind ? reads.filter((read) => kindOf(read) === kind) : reads;
  return (
    <div className="mt-6 flex flex-col gap-7">
      {readsByMonth(chosen)
        .filter(({ reads }) => reads.length > 0)
        .map(({ month, reads }) => {
          const name = format.month(monthOf(year, month));
          return (
            <section key={month} className="flex flex-col gap-3">
              <h2 className="border-border border-b pb-1.5 font-[640] font-serif text-[17px]">
                {name}
              </h2>
              <ul
                aria-label={name}
                className="grid grid-cols-[repeat(auto-fill,minmax(min(26rem,100%),1fr))] gap-x-10 gap-y-3"
              >
                {reads.map((read) => (
                  <li key={read.readingId}>
                    <div className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                        <BookRow
                          item={read}
                          namesReader={journal?.userId === undefined}
                        />
                      </div>
                      {read.user.id === session?.user.id && (
                        <EditButton
                          label={`${t("review.title")}: ${read.book.title}`}
                          pending={opening === read.readingId}
                          onClick={() =>
                            edit({
                              book: read.book,
                              readingId: read.readingId,
                            })
                          }
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
    </div>
  );
}
