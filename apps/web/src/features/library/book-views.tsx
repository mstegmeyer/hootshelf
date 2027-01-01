import { Link, useRouter } from "@tanstack/react-router";
import { Check } from "lucide-react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import { FormatIcon } from "../books/format-icon";
import { StatusLine } from "../books/status-line";
import { travelTo } from "../books/travelling-cover";
import type { LibraryItem } from "./queries";
import { markOpenedFromLibrary } from "./return-to-library";
import type { SeriesEntry } from "./series-gaps";

/** The last two levels of the path, as the grid and list show it. */
const shortPath = (path: string[]) => path.slice(-2).join(" · ");

export function BookLink({
  item,
  children,
  ...props
}: Omit<ComponentProps<"a">, "href" | "onClick"> & {
  item: { id: string };
}) {
  const router = useRouter();
  return (
    <Link
      to="/books/$bookId"
      params={{ bookId: item.id }}
      onClick={({ currentTarget }) => {
        markOpenedFromLibrary(item.id, router.state.location.state.__TSR_index);
        travelTo(item.id, currentTarget);
      }}
      {...props}
    >
      {children}
    </Link>
  );
}

export const shiftHeld = (event: React.ChangeEvent) =>
  (event.nativeEvent as MouseEvent).shiftKey;

/** In selection mode: which books are chosen, and how to choose one. */
export type BookSelection = {
  selected: ReadonlySet<string>;
  /** `range`: Shift was held. */
  onToggle: (id: string, range?: boolean) => void;
};

/**
 * A book's card or row: its link, or in selection mode a checkbox that the
 * whole card or row toggles, at `checkboxClass` inside it.
 */
function BookTarget({
  item,
  selection,
  className,
  checkboxClass,
  children,
}: {
  item: LibraryItem;
  selection?: BookSelection;
  className: string;
  checkboxClass?: string;
  children: React.ReactNode;
}) {
  if (!selection) {
    return (
      <BookLink item={item} className={className}>
        {children}
      </BookLink>
    );
  }
  const checked = selection.selected.has(item.id);
  return (
    <label className={cn(className, "relative cursor-pointer select-none")}>
      {children}
      {/* After the card, so that it is drawn on top of the cover. */}
      <input
        type="checkbox"
        aria-label={item.title}
        checked={checked}
        onChange={(event) => selection.onToggle(item.id, shiftHeld(event))}
        className={cn(
          "size-5 shrink-0 cursor-pointer accent-accent",
          checkboxClass,
        )}
      />
    </label>
  );
}

const lentBadge =
  "rounded-full bg-lent-tint px-2 font-medium text-lent text-xs leading-[18px]";

/** The cover shrinks inside, as the place in the grid is measured. */
const fading = (isOut: boolean) =>
  cn(
    "min-w-0 transition-opacity *:[transition:scale_var(--d-snap)_var(--ease-snap),filter_var(--d-snap)_var(--ease-snap)]",
    isOut && "opacity-20 *:scale-93 *:saturate-40",
  );

export function BookGrid({
  items,
  entries,
  showSeriesPosition = false,
  selection,
  out,
  busy,
}: {
  items: LibraryItem[];
  entries?: SeriesEntry[];
  showSeriesPosition?: boolean;
  selection?: BookSelection;
  /** Books that do not fit the filters being chosen: they fade in place. */
  out: ReadonlySet<string>;
  /** Whether others are on their way. */
  busy: boolean;
}) {
  const { t } = useTranslation(["library", "series"]);
  const rows: SeriesEntry[] =
    entries ?? items.map((item) => ({ kind: "book", item }));
  return (
    <ul
      aria-label={t("bookList")}
      aria-busy={busy || undefined}
      className="grid grid-cols-3 gap-x-3 gap-y-4 md:grid-cols-[repeat(auto-fill,minmax(min(140px,100%),1fr))] md:gap-x-7 md:gap-y-8"
    >
      {rows.map((entry) => {
        if (entry.kind === "gap") {
          return (
            <li
              key={`gap-${entry.position}`}
              data-settles={`gap-${entry.position}`}
              className={fading(out.size > 0)}
            >
              <div className="flex flex-col">
                <div className="flex aspect-[2/3] w-full items-center justify-center rounded-lg border border-control border-dashed bg-raised p-3 text-center text-ink-muted text-xs leading-4 md:text-[13px] md:leading-[18px]">
                  {t("series:missingVolume", { position: entry.position })}
                </div>
              </div>
            </li>
          );
        }
        const { item } = entry;
        return (
          <li
            key={item.id}
            data-settles={item.id}
            className={fading(out.has(item.id))}
          >
            <BookTarget
              item={item}
              selection={selection}
              className={cn(
                "flex min-w-0 flex-col text-ink no-underline hover:text-ink",
                selection?.selected.has(item.id) &&
                  "rounded-lg outline-2 outline-accent outline-offset-4",
              )}
              checkboxClass="absolute top-1.5 left-1.5 md:top-2 md:left-2"
            >
              <BookCover
                id={item.id}
                title={item.title}
                authors={item.authors}
                imageUrl={item.thumbnailUrl}
                size="grid"
                travels
              >
                {item.reading?.status === "read" && (
                  <span className="absolute top-1.5 right-1.5 flex size-[18px] items-center justify-center rounded-full bg-accent text-on-accent md:top-2 md:right-2 md:size-[22px]">
                    <Check
                      role="img"
                      aria-label={t("youReadThis")}
                      size={12}
                      strokeWidth={3}
                      className="md:size-3.5"
                    />
                  </span>
                )}
                {item.reading?.status === "reading" &&
                  item.reading.progress !== null && (
                    <span className="absolute right-0 bottom-0 left-1 h-1 bg-white/35 md:left-1.5 md:h-[5px]">
                      <span
                        className="block h-full bg-white"
                        style={{ width: `${item.reading.progress}%` }}
                      />
                    </span>
                  )}
                {/* The lent chip and the formats share the bottom edge; on a
                    narrow cover the formats move up a line. */}
                <span className="absolute right-1.5 bottom-2 left-3 flex flex-wrap-reverse items-center gap-1 md:right-2">
                  {item.availability === "lent" && (
                    <span className="rounded-full bg-lent-tint px-[7px] font-semibold text-[11px] text-lent leading-[18px] md:hidden">
                      {t("lentOutFilter")}
                    </span>
                  )}
                  {(item.ebook || item.audiobook) && (
                    <span className="ml-auto flex h-[18px] items-center gap-1 rounded-full bg-white px-1.5 text-pine shadow-sm md:h-[22px] md:gap-1.5 md:px-2">
                      {item.ebook && (
                        <FormatIcon
                          format="ebook"
                          label={t("format.ebook")}
                          size={12}
                          strokeWidth={2.5}
                          className="md:size-3.5"
                        />
                      )}
                      {item.audiobook && (
                        <FormatIcon
                          format="audiobook"
                          label={t("format.audiobook")}
                          size={12}
                          strokeWidth={2.5}
                          className="md:size-3.5"
                        />
                      )}
                    </span>
                  )}
                </span>
              </BookCover>
              {showSeriesPosition && item.series?.position != null && (
                <span className="mt-1.5 font-medium text-ink-muted text-xs leading-4 md:mt-2">
                  {t("series:bookNumber", { position: item.series.position })}
                </span>
              )}
              <span
                title={item.title}
                className={cn(
                  "line-clamp-2 break-words font-semibold text-[13px] leading-4 [overflow-wrap:anywhere] md:text-sm md:leading-5",
                  showSeriesPosition && item.series?.position != null
                    ? "mt-0.5"
                    : "mt-1.5 md:mt-2.5",
                )}
              >
                {item.title}
              </span>
              <span className="truncate text-ink-muted text-xs leading-4 md:text-[13px] md:leading-[18px]">
                {item.authors.join(", ")}
              </span>
              {item.availability === "lent" ? (
                <span
                  className={`mt-1 hidden self-start md:block ${lentBadge}`}
                >
                  <StatusLine
                    icon="lent"
                    label={t("lentTo", { name: item.lentTo })}
                  >
                    {item.lentTo}
                  </StatusLine>
                </span>
              ) : (
                item.copyCount > 0 && (
                  <span className="mt-1 hidden truncate text-ink-muted text-xs leading-[18px] md:block">
                    {item.locationPath.length > 0 ? (
                      <StatusLine icon="location">
                        {shortPath(item.locationPath)}
                      </StatusLine>
                    ) : (
                      t("noLocation")
                    )}
                  </span>
                )
              )}
            </BookTarget>
          </li>
        );
      })}
    </ul>
  );
}

/** In a narrow page the book and what stands beside it, otherwise a table. */
const columns =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 @3xl:grid-cols-[minmax(0,2.4fr)_minmax(0,1.6fr)_130px_170px_64px]";

export function BookList({
  items,
  entries,
  showSeriesPosition = false,
  selection,
  out,
  busy,
}: {
  items: LibraryItem[];
  entries?: SeriesEntry[];
  showSeriesPosition?: boolean;
  selection?: BookSelection;
  /** As in the grid. */
  out: ReadonlySet<string>;
  /** Whether others are on their way. */
  busy: boolean;
}) {
  const { t } = useTranslation(["library", "series"]);
  const format = useFormat();
  const rows: SeriesEntry[] =
    entries ?? items.map((item) => ({ kind: "book", item }));
  return (
    <div
      data-settles-frame
      className="overflow-hidden rounded-xl border border-border bg-surface"
    >
      <div
        className={cn(
          columns,
          "px-4 py-2.5 font-semibold text-ink-muted text-xs leading-[18px] @max-3xl:hidden",
        )}
      >
        <span>{t("columns.book")}</span>
        <span>{t("columns.location")}</span>
        <span>{t("columns.format")}</span>
        <span>{t("columns.reading")}</span>
        <span className="text-right">{t("columns.pages")}</span>
      </div>
      <ul aria-label={t("bookList")} aria-busy={busy || undefined}>
        {rows.map((entry) => {
          if (entry.kind === "gap") {
            return (
              <li
                key={`gap-${entry.position}`}
                data-settles={`gap-${entry.position}`}
                className={cn(
                  "border-border border-t px-4 py-3 text-ink-muted text-sm italic transition-opacity @max-3xl:first:border-t-0",
                  out.size > 0 && "opacity-20",
                )}
              >
                {t("series:missingVolume", { position: entry.position })}
              </li>
            );
          }
          const { item } = entry;
          return (
            <li
              key={item.id}
              data-settles={item.id}
              className={cn(
                "border-border border-t bg-surface transition-opacity @max-3xl:first:border-t-0",
                out.has(item.id) && "opacity-20",
              )}
            >
              <BookTarget
                item={item}
                selection={selection}
                className={cn(
                  `${columns} min-h-[62px] items-center px-4 py-2 text-ink text-sm no-underline hover:bg-raised hover:text-ink`,
                  selection?.selected.has(item.id) && "bg-accent-tint",
                )}
                // On the picture, so that the row stays as it is.
                checkboxClass="absolute top-1/2 left-[22px] -translate-y-1/2"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <BookCover
                    id={item.id}
                    title={item.title}
                    authors={item.authors}
                    imageUrl={item.thumbnailUrl}
                    size="spine"
                    travels
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold">
                      {showSeriesPosition && item.series?.position != null && (
                        <span className="mr-1.5 font-normal text-ink-muted">
                          {t("series:bookNumber", {
                            position: item.series.position,
                          })}
                          {" ·"}
                        </span>
                      )}
                      {item.title}
                    </span>
                    <span className="truncate text-[13px] text-ink-muted leading-[18px]">
                      {item.authors.join(", ")}
                    </span>
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1 @3xl:contents">
                  <span
                    className={cn(
                      "flex min-w-0 flex-col items-start",
                      item.availability !== "lent" && "@max-3xl:hidden",
                    )}
                  >
                    {item.availability === "lent" ? (
                      <span className={lentBadge}>
                        <StatusLine
                          icon="lent"
                          label={t("lentTo", { name: item.lentTo })}
                        >
                          {item.lentTo}
                        </StatusLine>
                      </span>
                    ) : item.copyCount === 0 ? null : item.locationPath.length >
                      0 ? (
                      <span className="max-w-full truncate">
                        <StatusLine icon="location">
                          {shortPath(item.locationPath)}
                        </StatusLine>
                      </span>
                    ) : (
                      <span className="text-ink-muted">{t("noLocation")}</span>
                    )}
                  </span>
                  <span className="flex items-center gap-2.5 text-ink-nav @max-3xl:hidden">
                    {item.copyCount > 0 && (
                      <FormatIcon format="print" label={t("format.print")} />
                    )}
                    {item.ebook && (
                      <FormatIcon format="ebook" label={t("format.ebook")} />
                    )}
                    {item.audiobook && (
                      <FormatIcon
                        format="audiobook"
                        label={t("format.audiobook")}
                      />
                    )}
                  </span>
                  <ReadingCell reading={item.reading} />
                  {/* A long length reaches into the gap instead of breaking. */}
                  <span className="flex justify-end whitespace-nowrap tabular-nums @max-3xl:hidden">
                    {item.pageCount ??
                      (item.duration === null
                        ? ""
                        : format.length(item.duration))}
                  </span>
                </span>
              </BookTarget>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReadingCell({ reading }: { reading: LibraryItem["reading"] }) {
  const { t } = useTranslation("library");
  if (!reading)
    return (
      <span className="text-ink-muted @max-3xl:hidden">
        {t("reading.none")}
      </span>
    );
  if (reading.status === "reading" && reading.progress !== null) {
    return (
      <span className="flex items-center gap-2">
        {t("readingProgress", { progress: reading.progress })}
        <span aria-hidden className="h-1.5 w-12 rounded-full bg-border">
          <span
            className="block h-1.5 rounded-full bg-accent"
            style={{ width: `${reading.progress}%` }}
          />
        </span>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2">
      {reading.status === "read" && (
        <Check
          aria-hidden
          size={16}
          strokeWidth={2.5}
          className="text-accent"
        />
      )}
      {t(`reading.${reading.status}`)}
    </span>
  );
}
