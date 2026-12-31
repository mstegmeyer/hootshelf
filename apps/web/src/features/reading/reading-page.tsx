import { fromIsoDate, todayIso } from "@hootshelf/core";
import {
  formatGoalPace,
  formatGoalProgress,
  goalActualPercent,
} from "@hootshelf/locales/goal-text";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, Share } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { LoadMore } from "../../components/ui/load-more";
import { Segmented } from "../../components/ui/segmented";
import { Select } from "../../components/ui/select";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { instanceQuery, sessionQuery } from "../../lib/session";
import { useDesktop } from "../../lib/use-desktop";
import { useErrorMessage } from "../../lib/use-error-message";
import { ListenButton } from "../audiobooks/listen-button";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { ReadButton } from "../reader/read-button";
import { PaceIcon } from "../statistics/goal-card";
import { GoalDialog } from "../statistics/goal-dialog";
import { statisticsQuery } from "../statistics/queries";
import { wishlistLinkQuery } from "../wishlist/queries";
import { ShareWishlistDialog } from "../wishlist/share-dialog";
import { placeTranslate, Reached } from "./book-reading";
import { useIsCleared } from "./clear-status";
import { ProgressDialog } from "./progress-dialog";
import {
  abandonedQuery,
  currentQuery,
  finishedQuery,
  type ReadingItem,
  refreshReading,
  wantQuery,
} from "./queries";
import { reachedText } from "./reached-text";
import { Stars } from "./review";
import { useFinish } from "./use-finish";

const tabs = ["reading", "want", "finished", "abandoned"] as const;
type Tab = (typeof tabs)[number];

const sectionTitle =
  "font-semibold font-serif text-xl leading-[26px] max-md:font-sans max-md:text-ink-muted max-md:text-xs max-md:uppercase max-md:leading-[18px] max-md:tracking-[0.06em]";
const muted = "text-ink-muted text-sm leading-5";
const textButton =
  "cursor-pointer font-semibold text-accent text-sm hover:text-accent-hover";
/** A text button beside a heading, tall enough to tap on a phone. */
const headingButton = cn(
  textButton,
  "inline-flex items-center gap-1.5 whitespace-nowrap align-bottom no-underline max-md:-my-3 max-md:min-h-11",
);

export function ReadingPage() {
  const { t } = useTranslation("reading");
  const { t: tStats } = useTranslation("statistics");
  const format = useFormat();
  useDocumentTitle(t("title"));
  const isDesktop = useDesktop();
  const [tab, setTab] = useState<Tab>("reading");
  const [editingGoal, setEditingGoal] = useState(false);
  const shows = (section: Tab) => isDesktop || tab === section;
  const { data: session } = useQuery(sessionQuery);
  const year = new Date().getFullYear();
  const finishedThisYear = useInfiniteQuery(finishedQuery(year));
  const finishedCount = finishedThisYear.data?.pages[0]?.total;
  const stats = useQuery({
    ...statisticsQuery(session?.user.id, year),
    enabled: Boolean(session?.user.id),
  });
  // The subtitle and the goal come in above everything else and push it down.
  // A tap at that moment would be lost, so nothing shows until both are there,
  // or until one has failed for the first time.
  const settling = [finishedThisYear, stats].some(
    (query) => query.isLoading && query.failureCount === 0,
  );
  const untilSettled = settling && "invisible";
  const goal = stats.data?.goal ?? null;
  const goalItems = goal
    ? [
        goal.books ? { kind: "books" as const, item: goal.books } : null,
        goal.pages ? { kind: "pages" as const, item: goal.pages } : null,
      ].filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    : [];

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={
          session && finishedCount !== undefined
            ? t("subtitle", {
                name: session.user.name,
                count: finishedCount,
                year,
              })
            : undefined
        }
      />
      {stats.data && (
        <div
          className={cn(
            "-mt-3 mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-ink-muted text-sm leading-5",
            untilSettled,
          )}
        >
          {goalItems.length > 0 ? (
            <>
              {goalItems.map(({ kind, item }) => {
                const progress = formatGoalProgress(
                  kind,
                  item,
                  tStats,
                  format.number,
                );
                const paceText = formatGoalPace(
                  kind,
                  item.pace,
                  tStats,
                  format.number,
                );
                const pct = format.number(goalActualPercent(item));
                const iconColor =
                  item.pace.status === "behind"
                    ? "text-lent"
                    : item.pace.status === "missed"
                      ? "text-ink-muted"
                      : "text-accent";
                return (
                  <span
                    key={kind}
                    className="inline-flex items-center gap-1.5 tabular-nums"
                  >
                    <PaceIcon status={item.pace.status} className={iconColor} />
                    <span>
                      {progress} ({pct}%)
                      {paceText ? ` — ${paceText}` : ""}
                    </span>
                  </span>
                );
              })}
              <button
                type="button"
                onClick={() => setEditingGoal(true)}
                className={textButton}
              >
                {tStats("goal.edit")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setEditingGoal(true)}
              className={textButton}
            >
              {tStats("goal.setForYear", { year })}
            </button>
          )}
        </div>
      )}
      <Segmented
        kind="switch"
        label={t("tabs.label")}
        className={cn("-mt-2 mb-4 grid grid-cols-4 md:hidden", untilSettled)}
        itemClassName="h-11 px-1 text-[13px] leading-4"
        items={tabs.map((key) => ({ value: key, label: t(`tabs.${key}`) }))}
        value={tab}
        onChange={setTab}
      />
      <div className={cn("flex flex-col gap-7", untilSettled)}>
        {shows("reading") && <CurrentlyReading />}
        {!isDesktop && tab === "reading" && (
          <WantSection reach="within" upNext />
        )}
        {shows("want") && (
          <>
            <WantSection reach="within" />
            <WantSection reach="wishlist" />
          </>
        )}
        {shows("finished") && <FinishedSection />}
        {shows("abandoned") && <AbandonedSection />}
      </div>
      {editingGoal && (
        <GoalDialog
          year={year}
          current={
            goal
              ? {
                  books: goal.books?.target ?? null,
                  pages: goal.pages?.target ?? null,
                }
              : null
          }
          onClose={() => setEditingGoal(false)}
        />
      )}
    </>
  );
}

function Section({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className={sectionTitle}>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Opens the add dialog over this page. */
function AddBookLink({
  describedBy,
  own,
  start,
  compact,
}: {
  /** The section's heading, which tells the buttons apart. */
  describedBy: string;
  own: "borrowed" | "reading-list";
  start?: boolean;
  /** Only a plus, where the words do not fit beside the heading. */
  compact?: boolean;
}) {
  const { t } = useTranslation("books");
  return (
    <Link
      to="/reading"
      search={{ add: true, own, start }}
      resetScroll={false}
      aria-label={compact ? t("add.title") : undefined}
      aria-describedby={describedBy}
      className={
        compact
          ? "-my-3 -mr-3 flex size-11 items-center justify-center text-accent hover:text-accent-hover"
          : headingButton
      }
    >
      {compact ? <Plus aria-hidden size={22} /> : t("add.title")}
    </Link>
  );
}

function BookTitleLink({ book }: { book: ReadingItem["book"] }) {
  return (
    <Link
      to="/books/$bookId"
      params={{ bookId: book.id }}
      className="text-ink no-underline hover:text-ink hover:underline"
    >
      {book.title}
    </Link>
  );
}

function CurrentlyReading() {
  const { t } = useTranslation(["reading", "reader"]);
  const format = useFormat();
  const current = useQuery(currentQuery);
  const finish = useFinish();
  const isCleared = useIsCleared();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const add = <AddBookLink describedBy="current-title" own="borrowed" start />;
  if (current.isError) {
    return (
      <Section id="current-title" title={t("current.title")} aside={add}>
        <QueryError
          error={current.error}
          onRetry={() => void current.refetch()}
        />
      </Section>
    );
  }
  const { data } = current;
  if (!data) return null;
  const items = data.items.filter(
    ({ id }) => !isCleared({ id, status: "reading" }),
  );

  return (
    <Section id="current-title" title={t("current.title")} aside={add}>
      {items.length === 0 ? (
        <p className={muted}>{t("current.empty")}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(380px,100%),1fr))] gap-3 md:gap-4">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex gap-3.5 rounded-xl border border-border bg-surface p-3.5 md:gap-5 md:p-5"
            >
              <BookCover
                id={item.book.id}
                title={item.book.title}
                authors={item.book.authors}
                imageUrl={item.book.thumbnailUrl}
                size="small"
                className="md:h-[132px] md:w-[88px]"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:gap-1">
                <h3 className="font-semibold font-serif text-[17px] leading-[22px] md:text-lg md:leading-6">
                  <BookTitleLink book={item.book} />
                </h3>
                <p className={muted}>
                  {[
                    item.book.authors.join(", "),
                    item.startedOn &&
                      t("current.started", {
                        date: format.date(fromIsoDate(item.startedOn)),
                      }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {!item.inLibrary && (
                  <OutsideBadge borrowedFrom={item.borrowedFrom} />
                )}
                <div className="mt-auto flex flex-col gap-2 pt-2.5 md:pt-3">
                  <Reached
                    bookId={item.book.id}
                    page={item.page}
                    time={item.time}
                    pageCount={item.book.pageCount}
                    duration={item.book.duration}
                  />
                  <div className="mt-1 flex flex-wrap gap-2">
                    {item.book.audiobookFileId && (
                      <ListenButton
                        book={{
                          id: item.book.id,
                          title: item.book.title,
                          authors: item.book.authors,
                          coverUrl: item.book.coverUrl,
                        }}
                        fileId={item.book.audiobookFileId}
                        className="h-9 px-3 md:px-3.5"
                      />
                    )}
                    {item.book.epubFileId && (
                      <ReadButton
                        fileId={item.book.epubFileId}
                        label={t("reader:continue")}
                        variant={
                          item.book.audiobookFileId ? "secondary" : "primary"
                        }
                        className="h-9 px-3 md:px-3.5"
                      />
                    )}
                    <ProgressDialog
                      book={item.book}
                      page={item.page}
                      time={item.time}
                      timeOnly={item.book.audiobookOnly}
                      trigger={
                        <Button
                          variant={
                            item.book.audiobookFileId || item.book.epubFileId
                              ? "secondary"
                              : "primary"
                          }
                          className="h-9 px-3 md:px-3.5"
                        >
                          {t("book.updateProgress")}
                        </Button>
                      }
                    />
                    <Button
                      variant="secondary"
                      pending={
                        finish.isPending &&
                        finish.variables.book.id === item.book.id
                      }
                      blocked={finish.isPending}
                      onClick={() =>
                        finish.mutate(
                          {
                            book: item.book,
                            before: { status: "reading" },
                          },
                          {
                            onError: (error) =>
                              toast({
                                message: errorMessage(error),
                                tone: "error",
                              }),
                          },
                        )
                      }
                      className="h-9 px-3 md:px-3.5"
                    >
                      {t("book.finished")}
                    </Button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function OutsideBadge({ borrowedFrom }: { borrowedFrom: string | null }) {
  const { t } = useTranslation("reading");
  return (
    <span className="mt-0.5 self-start rounded-full bg-chip px-2 py-px font-medium text-ink-nav text-xs leading-[18px]">
      {borrowedFrom
        ? t("borrowedFrom", { name: borrowedFrom })
        : t("notInLibrary")}
    </span>
  );
}

const coverWidth = 92;
const coverGap = 16;

/** How many covers of the row fit next to each other. */
function useColumns() {
  const [columns, setColumns] = useState(1);
  const ref = useCallback((element: HTMLUListElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0;
      setColumns(
        Math.max(1, Math.floor((width + coverGap) / (coverWidth + coverGap))),
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, columns };
}

function WantSection({
  reach,
  upNext = false,
}: {
  reach: "within" | "wishlist";
  /** The phone's short "Up next" row on the Reading tab. */
  upNext?: boolean;
}) {
  const { t } = useTranslation("reading");
  const { t: tWishlist } = useTranslation("wishlist");
  const list = useInfiniteQuery(wantQuery(reach));
  const isCleared = useIsCleared();
  const { has } = useHeld();
  // Gone from the library, a book is within reach only if it is borrowed.
  const isLeavingReach = ({ book, borrowedFrom }: ReadingItem) =>
    reach === "within" && !borrowedFrom && has(heldBook(book.id));
  const [expanded, setExpanded] = useState(false);
  const [sharing, setSharing] = useState(false);
  const isDesktop = useDesktop();
  const { ref, columns } = useColumns();
  const pages = list.data?.pages ?? [];
  const first = pages[0];
  const key = reach === "within" ? "want" : "wishlist";
  const { data: instance } = useQuery(instanceQuery);
  const { data: link } = useQuery({
    ...wishlistLinkQuery,
    enabled:
      key === "wishlist" && instance?.capabilities.wishlistLinks === true,
  });
  const id = upNext ? "up-next-title" : `${key}-title`;
  if (list.isError) {
    if (upNext) return null;
    return (
      <Section id={id} title={t(`${key}.title`)}>
        <QueryError error={list.error} onRetry={() => void list.refetch()} />
      </Section>
    );
  }
  const items = pages
    .flatMap((page) => page.items)
    .filter(({ id }) => !isCleared({ id, status: "want" }))
    .filter((item) => !isLeavingReach(item));
  if (!first || (upNext && items.length === 0)) return null;

  // An empty list is still shared while a link to it is on.
  const share = key === "wishlist" && (first.total > 0 || link?.token) && (
    <button
      type="button"
      onClick={() => setSharing(true)}
      className={headingButton}
    >
      <Share aria-hidden size={16} />
      {tWishlist("share")}
    </button>
  );
  const total = (
    <span className={muted}>
      {t(`${key}.total`, { count: first.total })}
      {first.total > columns && (
        <>
          {" · "}
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className={textButton}
          >
            {expanded ? t("showLess") : t("showAll")}
          </button>
        </>
      )}
      {isDesktop && share && <> · {share}</>}
    </span>
  );
  // On a phone the wishlist's buttons take the count's place beside the heading.
  const buttonsBeside = !isDesktop && key === "wishlist";
  const aside =
    key === "wishlist" ? (
      <div className="flex items-center gap-4">
        {isDesktop ? total : share}
        <AddBookLink describedBy={id} own="reading-list" compact={!isDesktop} />
      </div>
    ) : (
      total
    );
  return (
    <Section
      id={id}
      title={upNext ? t("upNext") : t(`${key}.title`)}
      aside={!upNext && aside}
    >
      {buttonsBeside && <p>{total}</p>}
      {sharing && <ShareWishlistDialog onClose={() => setSharing(false)} />}
      {items.length === 0 && <p className={muted}>{t(`${key}.empty`)}</p>}
      <ul
        ref={ref}
        aria-labelledby={id}
        className="grid grid-cols-[repeat(auto-fill,minmax(min(92px,100%),1fr))] gap-x-4 gap-y-5"
      >
        {(expanded ? items : items.slice(0, columns)).map((item) => (
          <li key={item.id} className="min-w-0">
            <Link
              to="/books/$bookId"
              params={{ bookId: item.book.id }}
              className="flex min-w-0 flex-col text-ink no-underline hover:text-ink"
            >
              <BookCover
                id={item.book.id}
                title={item.book.title}
                authors={item.book.authors}
                imageUrl={item.book.thumbnailUrl}
                size="grid"
                className="md:px-2.5 md:pt-3 md:pb-2.5 md:pl-3.5 md:shadow-[inset_5px_0_0_rgba(0,0,0,0.16)] md:[&>span:first-child]:text-[13px] md:[&>span:first-child]:leading-[17px] md:[&>span:last-child]:hidden [&>span:first-child]:pr-0"
              />
              <span
                title={item.book.title}
                className="mt-2 line-clamp-2 break-words font-semibold text-[13px] leading-[18px] [overflow-wrap:anywhere]"
              >
                {item.book.title}
              </span>
              <span className="truncate text-ink-muted text-xs leading-[18px]">
                {item.borrowedFrom && !item.inLibrary
                  ? t("want.borrowed")
                  : item.book.authors.join(", ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {expanded && <LoadMore list={list}>{t("loadMore")}</LoadMore>}
    </Section>
  );
}

const th =
  "px-4 py-2.5 text-left font-semibold text-ink-muted text-xs leading-[18px]";
const td = "px-4 py-2.5";
const collapsedRows = 6;

function Table({
  label,
  head,
  children,
}: {
  label: string;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table
        aria-label={label}
        className="w-full min-w-[600px] border-collapse text-sm leading-5"
      >
        <thead>
          <tr>{head}</tr>
        </thead>
        <tbody className="[&>tr]:border-border [&>tr]:border-t">
          {children}
        </tbody>
      </table>
    </div>
  );
}

function BookCell({ book }: { book: ReadingItem["book"] }) {
  return (
    <td className={td}>
      <div className="font-semibold">
        <BookTitleLink book={book} />
      </div>
      <div className="text-[13px] text-ink-muted leading-[18px]">
        {book.authors.join(", ")}
      </div>
    </td>
  );
}

function FinishedSection() {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState<number | "undated">(thisYear);
  const [expanded, setExpanded] = useState(false);
  const { data: session } = useQuery(sessionQuery);
  const { data: stats } = useQuery({
    ...statisticsQuery(session?.user.id, thisYear),
    enabled: !!session,
  });
  const list = useInfiniteQuery(finishedQuery(year));
  const isCleared = useIsCleared();
  const first = list.data?.pages[0];
  const items = (list.data?.pages ?? [])
    .flatMap((page) => page.items)
    .filter(({ id }) => !isCleared({ id, status: "read" }));
  const years = [...new Set([thisYear, year, ...(stats?.years ?? [])])]
    .filter((y) => y !== "undated")
    .sort((a, b) => Number(b) - Number(a));

  return (
    <Section
      id="finished-title"
      title={t("finished.title")}
      aside={
        <div className="flex items-center gap-4">
          <Link to="/statistics" className="font-semibold text-sm no-underline">
            {t("finished.statistics")}
          </Link>
          <Select
            aria-label={t("finished.year")}
            value={String(year)}
            onChange={(event) => {
              const value = event.target.value;
              setYear(value === "undated" ? value : Number(value));
              setExpanded(false);
            }}
            className="h-[34px] rounded-full pr-2 pl-3.5 font-medium text-[13px]"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            <option value="undated">{t("finished.undated")}</option>
          </Select>
        </div>
      }
    >
      {list.isError ? (
        <QueryError error={list.error} onRetry={() => void list.refetch()} />
      ) : first && items.length === 0 ? (
        <p className={muted}>
          {year === "undated"
            ? t("finished.emptyUndated")
            : t("finished.empty", { year })}
        </p>
      ) : (
        first && (
          <>
            <Table
              label={t("finished.title")}
              head={
                <>
                  <th scope="col" className={th}>
                    {t("finished.book")}
                  </th>
                  <th scope="col" className={th}>
                    {t("finished.date")}
                  </th>
                  <th scope="col" className={th}>
                    {t("finished.rating")}
                  </th>
                  <th scope="col" className={cn(th, "text-right")}>
                    {t("finished.pages")}
                  </th>
                  <th scope="col" className={th}>
                    {t("finished.library")}
                  </th>
                </>
              }
            >
              {(expanded ? items : items.slice(0, collapsedRows)).map(
                (item) => (
                  <tr key={item.id}>
                    <BookCell book={item.book} />
                    <td className={td}>
                      {item.endedOn
                        ? format.date(fromIsoDate(item.endedOn))
                        : t("finished.dateUnknown")}
                    </td>
                    <td className={td}>
                      {item.rating !== null ? (
                        <Stars rating={item.rating} size={14} />
                      ) : (
                        <span aria-hidden>–</span>
                      )}
                    </td>
                    <td className={cn(td, "text-right tabular-nums")}>
                      {item.book.pageCount ?? "–"}
                    </td>
                    <td className={td}>
                      {item.inLibrary
                        ? t("finished.inLibrary")
                        : item.borrowedFrom
                          ? t("borrowedFrom", { name: item.borrowedFrom })
                          : t("notInLibrary")}
                    </td>
                  </tr>
                ),
              )}
            </Table>
            {first.total > collapsedRows && (
              <p className="text-[13px] text-ink-muted leading-5">
                {!expanded &&
                  `${t("finished.showing", {
                    shown: collapsedRows,
                    total: first.total,
                  })} · `}
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                  className={cn(textButton, "text-[13px]")}
                >
                  {expanded ? t("showLess") : t("showAll")}
                </button>
              </p>
            )}
            {expanded && <LoadMore list={list}>{t("loadMore")}</LoadMore>}
          </>
        )
      )}
    </Section>
  );
}

function AbandonedSection() {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const list = useInfiniteQuery(abandonedQuery);
  const isCleared = useIsCleared();
  const pickUp = useMutation({
    mutationFn: (bookId: string) =>
      unwrap(
        api.reading.books[":bookId"].$put({
          param: { bookId },
          json: { status: "reading", date: todayIso() },
        }),
      ),
    onSuccess: () => refreshReading(queryClient),
    onError: (error) => toast({ message: errorMessage(error), tone: "error" }),
  });
  const pages = list.data?.pages ?? [];
  const first = pages[0];
  if (list.isError) {
    return (
      <Section id="abandoned-title" title={t("abandoned.title")}>
        <QueryError error={list.error} onRetry={() => void list.refetch()} />
      </Section>
    );
  }
  if (!first) return null;
  const items = pages
    .flatMap((page) => page.items)
    .filter(({ id }) => !isCleared({ id, status: "abandoned" }));

  return (
    <Section id="abandoned-title" title={t("abandoned.title")}>
      {items.length === 0 ? (
        <p className={muted}>{t("abandoned.empty")}</p>
      ) : (
        <>
          <Table
            label={t("abandoned.title")}
            head={
              <>
                <th scope="col" className={th}>
                  {t("abandoned.book")}
                </th>
                <th scope="col" className={th}>
                  {t("abandoned.stopped")}
                </th>
                <th scope="col" className={th}>
                  {t("abandoned.gotTo")}
                </th>
                <th scope="col" className={th}>
                  <span className="sr-only">{t("abandoned.action")}</span>
                </th>
              </>
            }
          >
            {items.map((item) => (
              <tr key={item.id}>
                <BookCell book={item.book} />
                <td className={td}>
                  {item.endedOn && format.date(fromIsoDate(item.endedOn))}
                </td>
                <td className={td}>
                  {reachedText(
                    {
                      page: item.page,
                      time: item.time,
                      pageCount: item.book.pageCount,
                      duration: item.book.duration,
                    },
                    placeTranslate(t),
                  ) ?? "–"}
                </td>
                <td className={cn(td, "text-right")}>
                  <Button
                    variant="secondary"
                    pending={
                      pickUp.isPending && pickUp.variables === item.book.id
                    }
                    blocked={pickUp.isPending}
                    onClick={() => pickUp.mutate(item.book.id)}
                    className="h-9 whitespace-nowrap px-3.5"
                  >
                    {t("abandoned.pickUp")}
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
          <LoadMore list={list}>{t("loadMore")}</LoadMore>
        </>
      )}
    </Section>
  );
}
