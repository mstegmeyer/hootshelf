import { formatPath } from "@hootshelf/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { LayoutGrid, List, Search } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState, PageHeader } from "../../components/shell/page-header";
import { searchFieldId } from "../../components/shell/shortcuts";
import { Button } from "../../components/ui/button";
import { LoadMore } from "../../components/ui/load-more";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useHeld } from "../../lib/held";
import { useDesktop } from "../../lib/use-desktop";
import { heldBook, removableItem } from "../books/removal";
import { locationsQuery } from "../locations/queries";
import { seriesQuery } from "../series/queries";
import { SeriesHeading } from "../series/series-heading";
import { LibraryLines } from "../transcripts/library-lines";
import { BookGrid, BookList } from "./book-views";
import { GettingStarted } from "./getting-started";
import { LibraryFilterBar, SortFilterSheet } from "./library-filters";
import { libraryQuery, suggestionsQuery, summaryQuery } from "./queries";
import { forgetOpenedBook, rememberLibrary } from "./return-to-library";
import {
  catalogueLookupOf,
  filtersOf,
  hasFilters,
  isNarrowed,
  type LibrarySearch,
  showSeriesGaps,
  summaryText,
} from "./search";
import { SelectionBar } from "./selection-bar";
import { withSeriesGaps } from "./series-gaps";
import { useLibrarySelection } from "./use-library-selection";

const viewKey = "library.view";
type View = "grid" | "list";

export function LibraryPage() {
  const { t } = useTranslation("library");
  useDocumentTitle(t("title"));
  const { data: allSeries = [] } = useQuery(seriesQuery);
  const search = useSearch({ from: "/_app/library" });
  const navigate = useNavigate({ from: "/library" });
  const filters = filtersOf(search);
  const setSearch = (changes: Partial<LibrarySearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...changes }), replace: true });

  useEffect(() => rememberLibrary(filters));
  useEffect(forgetOpenedBook, []);

  const [view, setView] = useState<View>(() =>
    localStorage.getItem(viewKey) === "list" ? "list" : "grid",
  );
  const chooseView = (next: View) => {
    localStorage.setItem(viewKey, next);
    setView(next);
  };
  const isDesktop = useDesktop();

  const summary = useQuery(summaryQuery);
  const counts = summary.data ?? { books: 0, locations: 0, lentOut: 0 };
  const { data: locations = [] } = useQuery(locationsQuery);
  const books = useInfiniteQuery(libraryQuery(filters));
  const { has } = useHeld();
  const items = (books.data?.pages ?? [])
    .flatMap((page) => page.items)
    .filter((item) => !has(heldBook(item.id)));
  const total = books.data?.pages[0]?.total ?? 0;

  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = books;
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
  const selectedLocation = locations.find((n) => n.id === filters.location);
  const selectedSeries = allSeries.find((s) => s.id === filters.series);
  const selecting = useLibrarySelection(items);
  const seriesEntries = showSeriesGaps(filters, hasNextPage)
    ? withSeriesGaps(items)
    : undefined;

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={
          <>
            {summaryText(
              t,
              counts,
              books.isSuccess && isNarrowed(filters) ? total : undefined,
            )}
            {counts.lentOut > 0 && (
              <>
                {" · "}
                <Link to="/loans" className="underline underline-offset-2">
                  {t("lentOut", { count: counts.lentOut })}
                </Link>
              </>
            )}
          </>
        }
        subtitlePending={!summary.data}
        actions={
          <div className="flex w-full flex-wrap items-center gap-3 md:w-auto">
            <SearchBox
              value={filters.q ?? ""}
              onChange={(q) => setSearch({ q: q || undefined })}
            />
            {hasBooks && (
              <SortFilterSheet filters={filters} onChange={setSearch} />
            )}
            <div
              className={cn(
                "hidden overflow-hidden rounded-lg border border-control",
                hasBooks && "md:flex",
              )}
            >
              <ViewButton
                label={t("gridView")}
                pressed={view === "grid"}
                onClick={() => chooseView("grid")}
              >
                <LayoutGrid aria-hidden size={16} />
              </ViewButton>
              <ViewButton
                label={t("listView")}
                pressed={view === "list"}
                onClick={() => chooseView("list")}
              >
                <List aria-hidden size={16} />
              </ViewButton>
            </div>
            {hasBooks && (
              <Button
                ref={selecting.start}
                variant="secondary"
                aria-pressed={selecting.active}
                onClick={selecting.toggleActive}
                className="h-11 shrink-0 rounded-[10px] border-0 bg-segment aria-pressed:bg-ink aria-pressed:text-on-ink md:h-10 md:rounded-lg md:border md:bg-surface"
              >
                {t("selection.start")}
              </Button>
            )}
          </div>
        }
      />

      <GettingStarted summary={summary.data} />

      {selectedSeries && (
        <SeriesHeading
          series={selectedSeries}
          onDeleted={() => setSearch({ series: undefined })}
        />
      )}

      {hasBooks && <LibraryFilterBar filters={filters} onChange={setSearch} />}

      {books.isError && (
        <QueryError error={books.error} onRetry={() => void books.refetch()} />
      )}

      {books.isSuccess && items.length === 0 && !hasNextPage && (
        <EmptyState>
          {hasFilters(filters) ? (
            <>
              <p>{t("noMatches")}</p>
              <div className="mt-2 flex flex-col items-center gap-2">
                <Link to="/library" search={{}} className="font-semibold">
                  {t("clearFilters")}
                </Link>
                {filters.q && <Suggestions q={filters.q} />}
                {filters.q && (
                  <Link
                    to="/library"
                    search={(prev) => ({
                      ...prev,
                      ...catalogueLookupOf(filters.q ?? ""),
                    })}
                    className="font-semibold"
                  >
                    {t("lookUpInCatalogues", { q: filters.q })}
                  </Link>
                )}
              </div>
            </>
          ) : (
            <>
              <p>{t("empty")}</p>
              <p className="mt-1">{t("emptyHow")}</p>
              <Link
                to="/library"
                search={{ add: true }}
                className="mt-2 inline-block font-semibold"
              >
                {t("addFirst")}
              </Link>
            </>
          )}
        </EmptyState>
      )}

      {items.length > 0 &&
        (view === "list" && isDesktop ? (
          <BookList
            items={items}
            entries={seriesEntries}
            showSeriesPosition={Boolean(filters.series)}
            selection={selecting.selection}
          />
        ) : (
          <BookGrid
            items={items}
            entries={seriesEntries}
            showSeriesPosition={Boolean(filters.series)}
            selection={selecting.selection}
          />
        ))}

      <div ref={sentinel} />
      {(items.length > 0 || hasNextPage) && (
        <div className="mt-6 flex flex-col items-center gap-3">
          <p
            aria-live="polite"
            className="text-center text-[13px] text-ink-muted leading-5"
          >
            {t("shown", { shown: items.length, total })}
          </p>
          <LoadMore list={books}>{t("loadMore")}</LoadMore>
        </div>
      )}
      {books.isSuccess && !hasNextPage && <LibraryLines filters={filters} />}
      {selecting.active && (
        <>
          {/* Room to scroll the last books out from under the bar. */}
          <div aria-hidden className="h-32 md:h-20" />
          <SelectionBar
            bookIds={selecting.bookIds}
            books={selecting.books.map(removableItem)}
            from={
              selectedLocation && {
                id: selectedLocation.id,
                name: formatPath(selectedLocation.path),
              }
            }
            onSelectAll={selecting.selectAll}
            onDone={selecting.end}
          />
        </>
      )}
    </>
  );
}

/** "Did you mean": books close to a search with a typo, if any. */
function Suggestions({ q }: { q: string }) {
  const { t } = useTranslation("library");
  const headingId = useId();
  const { has } = useHeld();
  const { data } = useQuery(suggestionsQuery(q));
  const items = data?.items.filter((item) => !has(heldBook(item.id))) ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="my-2">
      <p id={headingId}>{t("didYouMean")}</p>
      <ul className="mt-1 flex flex-col items-center gap-1">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to="/books/$bookId"
              params={{ bookId: item.id }}
              className="font-semibold"
            >
              {item.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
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

function ViewButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex h-[38px] w-10 cursor-pointer items-center justify-center",
        pressed ? "bg-ink text-on-ink" : "bg-surface text-ink hover:bg-ground",
      )}
    >
      {children}
    </button>
  );
}
