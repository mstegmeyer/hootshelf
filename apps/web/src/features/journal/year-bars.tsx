import { todayIso } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useGenreName } from "../genres/queries";
import type { Bar } from "../statistics/queries";
import { JournalSection } from "./journal-section";
import type { Journal } from "./queries";

type Row = {
  id: string;
  label: string;
  books: number;
  muted?: boolean;
  onSelect: () => void;
};

const genresShown = 6;

export function YearByYear({
  statistics,
  onShow,
}: {
  statistics: Journal["statistics"];
  onShow: (bar: Bar) => void;
}) {
  const { t } = useTranslation(["journal", "statistics"]);
  const format = useFormat();
  const thisYear = Number(todayIso().slice(0, 4));
  const { booksPerYear, undated, allTime } = statistics;
  if (allTime === 0) return null;
  return (
    <JournalSection title={t("years.title")}>
      <BarRows
        labelClassName="min-w-10 tabular-nums"
        rows={[
          ...booksPerYear.map(({ year, books }) => ({
            id: String(year),
            label: String(year),
            books,
            onSelect: () => onShow({ kind: "finished", year }),
          })),
          ...(undated
            ? [
                {
                  id: "undated",
                  label: t("years.undated"),
                  books: undated,
                  muted: true,
                  onSelect: () => onShow({ kind: "undated" }),
                },
              ]
            : []),
        ]}
      />
      <p className="text-[13px] text-ink-muted leading-5">
        {t("statistics:perYear.allTime", { count: allTime })}
        {booksPerYear.some(({ year }) => year === thisYear) &&
          ` ${t("statistics:perYear.untilToday", {
            year: thisYear,
            date: format.dayMonth(new Date()),
          })}`}
      </p>
    </JournalSection>
  );
}

export function Genres({
  statistics,
  year,
  onShow,
}: {
  statistics: Journal["statistics"];
  year: number;
  onShow: (bar: Bar) => void;
}) {
  const { t, i18n } = useTranslation(["journal", "genres"]);
  const genreName = useGenreName();
  const [all, setAll] = useState(false);
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  if (statistics.byGenre.length === 0) return null;
  // The server's order (most first, no genre last); ties alphabetically by the
  // names this language shows.
  const rows = statistics.byGenre
    .map((row) => ({
      id: row.genre?.id ?? "none",
      label: row.genre ? genreName(row.genre) : t("genres:none"),
      books: row.books,
      muted: row.genre === null,
    }))
    .sort(
      (a, b) =>
        Number(a.muted) - Number(b.muted) ||
        b.books - a.books ||
        collator.compare(a.label, b.label),
    )
    .map((row) => ({
      ...row,
      onSelect: () =>
        onShow({ kind: "genre", year, genreId: row.id, genre: row.label }),
    }));
  const more = rows.length - genresShown;
  return (
    <JournalSection title={t("genres:title")}>
      <BarRows
        labelClassName="w-[40%] max-w-44 break-words"
        rows={all ? rows : rows.slice(0, genresShown)}
      />
      {!all && more > 0 && (
        <Button
          variant="ghost"
          size="small"
          className="self-start"
          onClick={() => setAll(true)}
        >
          {t("genres.more", { count: more })}
        </Button>
      )}
    </JournalSection>
  );
}

function BarRows({
  rows,
  labelClassName,
}: {
  rows: Row[];
  labelClassName: string;
}) {
  const { t } = useTranslation("statistics");
  const most = Math.max(1, ...rows.map((row) => row.books));
  return (
    <dl className="flex flex-col gap-2.5 touch:gap-6">
      {rows.map((row) => (
        <div key={row.id} className="group relative flex items-center gap-3">
          <dt
            className={cn(
              "shrink-0 text-[13px] text-ink-muted leading-5",
              labelClassName,
            )}
          >
            {/* The button's area covers the whole row and half of each gap. */}
            <button
              type="button"
              aria-label={t("charts.monthBooks", {
                month: row.label,
                count: row.books,
              })}
              onClick={row.onSelect}
              className="cursor-pointer text-left after:absolute after:inset-x-0 after:-inset-y-[5px] touch:after:-inset-y-3"
            >
              {row.label}
            </button>
          </dt>
          <dd className="flex min-w-0 flex-1 items-center gap-2">
            <span
              aria-hidden
              className={cn(
                "h-5 rounded-r transition-[width] duration-(--d-settle) ease-settle",
                row.muted
                  ? "bg-control group-hover:bg-ink-muted"
                  : "bg-read group-hover:bg-read",
              )}
              style={{ width: `${(row.books / most) * 88}%` }}
            />
            <span className="font-semibold text-[13px] tabular-nums leading-5">
              {row.books}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
