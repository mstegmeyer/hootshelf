import { formatPath } from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  Check,
  LayoutGrid,
  Library,
  List,
  type LucideIcon,
  Plus,
  Search,
  SquareCheckBig,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState, PageHeader } from "../../components/shell/page-header";
import { searchFieldId } from "../../components/shell/shortcuts";
import { Button, buttonVariants } from "../../components/ui/button";
import { LoadMore } from "../../components/ui/load-more";
import { Segmented } from "../../components/ui/segmented";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { removableItem } from "../books/removal";
import { useHeldBooks } from "../books/use-held-books";
import { locationsQuery } from "../locations/queries";
import { seriesQuery } from "../series/queries";
import { SeriesHeading } from "../series/series-heading";
import { useGoneSeries } from "../series/use-gone-series";
import { LibraryLines } from "../transcripts/library-lines";
import { ActiveFilters } from "./active-filters";
import { BookGrid, BookList } from "./book-views";
import { FilterPanel } from "./filter-panel";
import { GettingStarted } from "./getting-started";
import { useFilters } from "./library-filters";
import { NothingFound } from "./nothing-found";
import { knownBook, summaryQuery } from "./queries";
import { forgetOpenedBook, rememberLibrary } from "./return-to-library";
import {
  filtersOf,
  isNarrowed,
  type LibrarySearch,
  type LibraryView,
  parseLibrarySearch,
  showSeriesGaps,
  summaryText,
} from "./search";
import { SelectionBar } from "./selection-bar";
import { withSeriesGaps } from "./series-gaps";
import { SettlingBooks } from "./settling-books";
import { ShelvesView, useShelves } from "./shelves-view";
import { SortMenu } from "./sort-menu";
import { useFilteredBooks } from "./use-filtered-books";
import { useLibrarySelection } from "./use-library-selection";

const viewKey = "library.view";

/** "grid" is what covers were called when there were two views. */
const storedView = (): LibraryView => {
  const stored = localStorage.getItem(viewKey);
  return stored === "list" || stored === "shelves" ? stored : "covers";
};

export function LibraryPage() {
  const { t } = useTranslation(["library", "books", "common"]);
  useDocumentTitle(t("title"));
  const { data: allSeries = [] } = useQuery(seriesQuery);
  const search = useSearch({ from: "/_app/library" });
  const navigate = useNavigate({ from: "/library" });
  const filters = filtersOf(search);
  const setSearch = (changes: Partial<LibrarySearch>) =>
    navigate({
      search: (prev) => ({ ...prev, ...changes }),
      replace: true,
      resetScroll: false,
    });

  useGoneSeries(filters.series, () => setSearch({ series: undefined }));
  useEffect(() => rememberLibrary(filters));
  useEffect(forgetOpenedBook, []);

  const [chosenView, setView] = useState(storedView);
  const view = search.view ?? chosenView;
  const chooseView = (next: LibraryView) => {
    localStorage.setItem(viewKey, next === "covers" ? "grid" : next);
    setView(next);
    if (search.view) setSearch({ view: undefined });
  };
  const onShelves = view === "shelves";
  const BookView = view === "list" ? BookList : BookGrid;

  const summary = useQuery(summaryQuery);
  const going = useHeldBooks();
  const isGoing = ({ id }: { id: string }) => going.includes(id);
  const queryClient = useQueryClient();
  const lentGoing = going.filter(
    (id) => knownBook(queryClient, id)?.availability === "lent",
  ).length;
  const counts = summary.data ?? { books: 0, lentOut: 0 };
  const { data: locations = [] } = useQuery(locationsQuery);

  const heading = useRef<HTMLHeadingElement>(null);
  const [choosing, setChoosing] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const { answer, list, out } = useFilteredBooks(filters, choosing);
  const isWaiting = answer.isPlaceholderData || list.isPlaceholderData;
  /** Those of the books in sight, until the new ones are there. */
  const shownFilters = list.data?.pages[0]?.filters ?? filters;
  const { all: offered } = useFilters(filters);
  const { all: shownChoices } = useFilters(shownFilters);
  const hasMore = Boolean(list.data?.pages.at(-1)?.nextCursor);
  const loaded = (list.data?.pages ?? []).flatMap((page) => page.items);
  const items = loaded.filter((item) => !isGoing(item));
  const held = loaded.filter(isGoing);
  const totalOf = ({ data }: typeof list) =>
    (data?.pages[0]?.total ?? 0) -
    (data?.pages ?? []).flatMap((page) => page.items).filter(isGoing).length;
  const answered = answer.data?.pages[0]?.filters ?? filters;

  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  const isOffline = answer.fetchStatus === "paused";
  useEffect(() => {
    const element = sentinel.current;
    if (!element || !hasNextPage) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "800px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Filters, sort and view only help once the household has a book: a search
  // with no matches keeps them.
  const hasBooks = summary.data?.books !== 0;
  const selectedLocation = locations.find(
    (n) => n.id === shownFilters.location,
  );
  const selectedSeries = allSeries.find((s) => s.id === shownFilters.series);
  const shelved = useShelves(filters, onShelves);
  const spines = (shelved.shelves ?? []).flatMap((shelf) => shelf.spines);
  const selecting = useLibrarySelection<{ id: string }>(
    onShelves
      ? // In the order they stand in, which is what a range follows.
        [...new Set(spines.map((spine) => spine.book.id))].map((id) => ({ id }))
      : items.filter((item) => !out.has(item.id)),
  );
  const selectedIds = new Set(selecting.bookIds);
  const selectedBooks = onShelves
    ? shelved.books.filter(({ id }) => selectedIds.has(id))
    : items.filter(({ id }) => selectedIds.has(id)).map(removableItem);
  const lent = new Set(
    onShelves
      ? spines.filter((spine) => spine.lent).map((spine) => spine.book.id)
      : items.filter((item) => item.hasLentCopy).map((item) => item.id),
  );
  const isBlocked = onShelves ? shelved.isWaiting : isWaiting;
  const selectLabel = t(
    selecting.active ? "selection.done" : "selection.start",
  );
  const SelectIcon = selecting.active ? Check : SquareCheckBig;
  const seriesEntries = showSeriesGaps(shownFilters, hasMore)
    ? withSeriesGaps(items)
    : undefined;

  return (
    <>
      <PageHeader
        titleRef={heading}
        title={t("title")}
        subtitle={
          <>
            <span aria-live="polite">
              {isOffline && t("common:errors.network")}
            </span>
            {!isOffline &&
              summaryText(
                t,
                Math.max(0, counts.books - going.length),
                answer.isSuccess && isNarrowed(answered)
                  ? totalOf(answer)
                  : undefined,
              )}
            {!isOffline &&
              counts.lentOut > lentGoing &&
              !isNarrowed(answered) && (
                <>
                  {", "}
                  <Link to="/people" className="underline underline-offset-2">
                    {t("lentOfThem", { count: counts.lentOut - lentGoing })}
                  </Link>
                </>
              )}
          </>
        }
        subtitlePending={!summary.data}
        actions={
          <div className="flex w-full items-center gap-2.5 md:w-auto">
            <SearchBox
              value={filters.q ?? ""}
              onChange={(q) => setSearch({ q: q || undefined })}
            />
            <Link
              to="/library"
              search={(prev) => ({ ...parseLibrarySearch(prev), add: true })}
              aria-label={t("books:add.title")}
              className={cn(buttonVariants(), "max-md:w-11 max-md:px-0")}
            >
              <Plus aria-hidden size={18} />
              <span className="max-md:hidden">{t("books:add.title")}</span>
            </Link>
          </div>
        }
      />

      <GettingStarted summary={summary.data} />

      {selectedSeries && (
        <SeriesHeading
          key={selectedSeries.id}
          series={selectedSeries}
          withGaps={Boolean(seriesEntries)}
        />
      )}

      {hasBooks && (
        <div className="mb-6 flex flex-wrap items-start gap-2">
          <Segmented
            kind="switch"
            label={t("shelves.view")}
            value={view}
            onChange={chooseView}
            items={[
              {
                value: "covers",
                label: (
                  <ViewName icon={LayoutGrid} name={t("shelves.covers")} />
                ),
              },
              {
                value: "shelves",
                label: <ViewName icon={Library} name={t("shelves.shelves")} />,
              },
              {
                value: "list",
                label: <ViewName icon={List} name={t("shelves.list")} />,
              },
            ]}
            className="flex"
            itemClassName="flex items-center gap-2 px-3.5"
          />
          <FilterPanel
            filters={filters}
            offered={offered}
            open={choosing}
            onOpenChange={setChoosing}
            onChange={setSearch}
            button={filterButton}
          />
          <ActiveFilters
            // On a phone its chip takes a line, which is to push the books
            // down when they change and not while those of before still show.
            q={filters.q && shownFilters.q}
            filters={offered}
            onChange={setSearch}
            afterLast={filterButton}
            className="max-lg:order-last max-lg:w-full"
          />
          <div className="ml-auto flex gap-1">
            {/* Shelves keep one order, as on the phone. */}
            {!onShelves && <SortMenu filters={filters} onChange={setSearch} />}
            <Button
              ref={selecting.start}
              variant="ghost"
              aria-label={selectLabel}
              onClick={selecting.toggleActive}
              className={cn(
                "max-lg:w-(--h-usual) max-lg:px-0",
                selecting.active &&
                  "bg-ink text-on-ink hover:bg-ink hover:text-on-ink",
              )}
            >
              <SelectIcon aria-hidden size={18} />
              <span className="max-lg:hidden">{selectLabel}</span>
            </Button>
          </div>
        </div>
      )}

      {answer.isError && (
        <QueryError
          error={answer.error}
          onRetry={() => void answer.refetch()}
        />
      )}
      {onShelves && shelved.error && !answer.isError && (
        <QueryError
          error={shelved.error}
          onRetry={() => void shelved.refetch()}
        />
      )}

      {list.isSuccess &&
        items.length === 0 &&
        !hasMore &&
        (isNarrowed(shownFilters) ? (
          <NothingFound
            filters={shownFilters}
            named={shownChoices}
            onChange={(changes) => {
              // The buttons that had the focus are about to go.
              heading.current?.focus();
              setSearch(changes);
            }}
          />
        ) : (
          <EmptyState>
            <p>{t("empty")}</p>
            <p className="mt-1">{t("emptyHow")}</p>
            <Link
              to="/library"
              search={{ add: true }}
              className="mt-2 inline-block font-semibold"
            >
              {t("addFirst")}
            </Link>
          </EmptyState>
        ))}

      {onShelves ? (
        shelved.shelves &&
        !(items.length === 0 && isNarrowed(shownFilters)) && (
          <ShelvesView
            shelves={shelved.shelves}
            location={shelved.location}
            selection={selecting.selection}
            busy={shelved.isWaiting}
            narrowed={isNarrowed(shownFilters)}
            onSelect={(id) => selecting.choose([id])}
          />
        )
      ) : (
        <SettlingBooks
          key={view}
          cause={
            list.data &&
            JSON.stringify([shownFilters, held.map((item) => item.id)])
          }
          outdated={isWaiting}
        >
          {items.length > 0 && (
            <BookView
              items={items}
              entries={seriesEntries}
              showSeriesPosition={Boolean(shownFilters.series)}
              selection={selecting.selection}
              out={out}
              busy={isWaiting}
            />
          )}
        </SettlingBooks>
      )}

      {/* Here, so that Tab reaches it right after the books. */}
      {selecting.active && (
        <SelectionBar
          bookIds={selecting.bookIds}
          books={selectedBooks}
          lent={lent}
          shown={selecting.shown}
          from={
            selectedLocation && {
              id: selectedLocation.id,
              name: formatPath(selectedLocation.path),
            }
          }
          blocked={isBlocked}
          onSelectAll={selecting.selectAll}
          onDone={selecting.end}
        />
      )}

      {!onShelves && (
        <>
          <div ref={sentinel} />
          {(items.length > 0 || hasMore) && (
            <div className="mt-6 flex flex-col items-center gap-3">
              <p
                aria-live="polite"
                className="text-center text-[13px] text-ink-muted leading-5"
              >
                {t("shown", { shown: items.length, total: totalOf(list) })}
              </p>
              <LoadMore
                list={{
                  hasNextPage: hasMore,
                  isFetchingNextPage,
                  fetchNextPage,
                }}
                blocked={isWaiting}
              >
                {t("loadMore")}
              </LoadMore>
            </div>
          )}
        </>
      )}
      {list.isSuccess && (onShelves || !hasMore) && (
        <LibraryLines filters={shownFilters} />
      )}
      {/* Room to scroll the last books out from under the bar. */}
      {selecting.active && <div aria-hidden className="h-32 md:h-20" />}
    </>
  );
}

function ViewName({ icon: Icon, name }: { icon: LucideIcon; name: string }) {
  return (
    <>
      <Icon aria-hidden size={17} />
      <span className="max-md:sr-only">{name}</span>
    </>
  );
}

function SearchBox({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("library");
  const [text, setText] = useState(value);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => latest.current(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text, value]);

  return (
    <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[10px] bg-segment px-3 text-ink-muted md:h-10 md:w-80 md:flex-none md:rounded-lg md:border md:border-control md:bg-surface">
      <Search aria-hidden size={16} />
      <input
        id={searchFieldId}
        type="search"
        aria-label={t("search")}
        title={t("searchShortcut")}
        placeholder={t("searchPlaceholder")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none md:text-sm"
      />
    </label>
  );
}
