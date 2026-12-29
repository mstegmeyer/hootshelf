import {
  listeningChart,
  perDayDisplay,
  type ReadFormat,
} from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { Segmented } from "../../components/ui/segmented";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { sessionQuery } from "../../lib/session";
import { FormatIcon } from "../books/format-icon";
import { type GenreRef, useGenreName } from "../genres/queries";
import { BooksDialog } from "./books-dialog";
import { Card } from "./card";
import { GoalSection } from "./goal-card";
import { GoalDialog } from "./goal-dialog";
import { MonthChart } from "./month-chart";
import { type Bar, membersQuery, statisticsQuery } from "./queries";

const household = "household";

const wideLabel = "w-[40%] max-w-44 break-words";

/** One minute in milliseconds, the unit of a listening tile. */
const minuteMs = 60_000;

export function StatisticsPage() {
  const { t } = useTranslation("statistics");
  useDocumentTitle(t("title"));
  const format = useFormat();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const { data: session } = useQuery(sessionQuery);
  const { data: members = [], isPending: membersPending } =
    useQuery(membersQuery);
  const [chosen, setChosen] = useState<string>();
  const [bar, setBar] = useState<Bar | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const who = chosen ?? session?.user.id ?? household;
  const userId = who === household ? undefined : who;
  const isSelf = userId !== undefined && userId === session?.user.id;
  const statsQuery = useQuery({
    ...statisticsQuery(userId, year),
    placeholderData: (previous) => previous,
  });
  const stats = statsQuery.data;
  const listening = stats && listeningChart(stats.timePerMonth);
  const pagesDisplay =
    stats && perDayDisplay(stats.pagesRead, stats.pagesPerDay, 1);
  const timeDisplay =
    stats && perDayDisplay(stats.timeListened, stats.timePerDay, minuteMs);
  // Listening and ratings add a tile each: five tiles get their own layout,
  // four and fewer keep the auto-fit grid.
  const fiveTiles =
    stats !== undefined &&
    stats.timeListened > 0 &&
    stats.averageRating !== null;
  const fiveOnly = (classes: string) => (fiveTiles ? classes : undefined);

  const me = members.find((m) => m.id === session?.user.id);
  const choices = [
    ...(me ? [me] : []),
    ...members.filter((m) => m !== me),
    { id: household, name: t("household") },
  ];
  const name = members.find((m) => m.id === who)?.name;
  const years = [thisYear, thisYear + 1, ...(stats?.years ?? [])];

  return (
    <>
      <PageHeader
        title={t("title")}
        subtitle={
          name
            ? t("subtitle", { name, year })
            : t("subtitleHousehold", { year })
        }
        actions={
          <div className="flex w-full items-center gap-3 max-md:flex-col-reverse max-md:items-stretch md:w-auto md:flex-wrap">
            <Segmented
              kind="switch"
              label={t("whose")}
              // The members push "Household" aside when they come in, and a tap
              // at that moment would be lost.
              className={cn(
                "flex overflow-x-auto [scrollbar-width:none] md:rounded-[9px]",
                membersPending && "invisible",
              )}
              itemClassName="h-11 flex-1 whitespace-nowrap px-3.5 text-sm md:h-[34px] md:flex-none md:rounded-md md:text-[13px]"
              items={choices.map((choice) => ({
                value: choice.id,
                label: choice.name,
              }))}
              value={who}
              onChange={setChosen}
            />
            <div className="flex items-center justify-center gap-1 rounded-lg md:h-10 md:border md:border-control md:bg-surface md:px-1">
              <StepButton
                label={t("previousYear")}
                disabled={year <= Math.min(...years)}
                onClick={() => setYear(year - 1)}
              >
                <ChevronLeft aria-hidden size={16} />
              </StepButton>
              <span
                aria-live="polite"
                className="min-w-11 text-center font-semibold text-base tabular-nums md:text-sm"
              >
                {year}
              </span>
              <StepButton
                label={t("nextYear")}
                disabled={year >= Math.max(...years)}
                onClick={() => setYear(year + 1)}
              >
                <ChevronRight aria-hidden size={16} />
              </StepButton>
            </div>
          </div>
        }
      />
      {statsQuery.isError ? (
        <QueryError
          error={statsQuery.error}
          onRetry={() => void statsQuery.refetch()}
        />
      ) : (
        stats && (
          <div className="flex flex-col gap-3 md:gap-6">
            <GoalSection
              year={year}
              isHousehold={userId === undefined}
              isSelf={isSelf}
              goal={stats.goal}
              memberGoals={stats.memberGoals}
              onEdit={() => setEditingGoal(true)}
            />
            <div
              className={cn(
                "grid grid-cols-2 gap-2 md:gap-4",
                fiveTiles
                  ? "md:grid-cols-6 min-[86rem]:grid-cols-5"
                  : "md:grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))]",
              )}
            >
              <Tile
                label={t("tiles.booksFinished")}
                value={format.number(stats.booksFinished)}
                note={t("tiles.previousYear", {
                  count:
                    stats.booksPerYear.find((y) => y.year === year - 1)
                      ?.books ?? 0,
                  year: year - 1,
                })}
                className={fiveOnly("md:col-span-2 min-[86rem]:col-span-1")}
              />
              <Tile
                label={t("tiles.pagesRead")}
                value={format.number(stats.pagesRead)}
                note={
                  pagesDisplay === "underOne"
                    ? t("tiles.pagesPerDayUnderOne")
                    : pagesDisplay === "value"
                      ? t("tiles.perDay", {
                          value: format.number(stats.pagesPerDay),
                        })
                      : undefined
                }
                className={fiveOnly("md:col-span-2 min-[86rem]:col-span-1")}
              />
              <Tile
                label={t("tiles.pagesPerDay")}
                value={
                  pagesDisplay === "underOne"
                    ? t("tiles.underOne")
                    : format.number(stats.pagesPerDay)
                }
                className="md:hidden"
              />
              {stats.timeListened > 0 && (
                <>
                  <Tile
                    label={t("tiles.timeListened")}
                    value={format.length(stats.timeListened)}
                    note={
                      timeDisplay === "underOne"
                        ? t("tiles.perDayUnderOne")
                        : timeDisplay === "value"
                          ? t("tiles.perDay", {
                              value: format.length(stats.timePerDay),
                            })
                          : undefined
                    }
                    className={fiveOnly("md:col-span-2 min-[86rem]:col-span-1")}
                  />
                  <Tile
                    label={t("tiles.timePerDay")}
                    value={
                      timeDisplay === "underOne"
                        ? t("tiles.underOneMinute")
                        : format.length(stats.timePerDay)
                    }
                    className="md:hidden"
                  />
                </>
              )}
              <Tile
                label={t("tiles.outside")}
                value={format.number(stats.notInLibrary)}
                note={t("tiles.ofBooks", { count: stats.booksFinished })}
                className={fiveOnly("md:col-span-3 min-[86rem]:col-span-1")}
              />
              {stats.averageRating !== null && (
                <Tile
                  label={t("tiles.averageRating")}
                  value={format.number(stats.averageRating)}
                  note={t("tiles.outOfFive")}
                  className={cn(
                    // Last tile: the phone count is odd exactly when ratings show.
                    "max-md:col-span-2",
                    fiveOnly("md:col-span-3 min-[86rem]:col-span-1"),
                  )}
                />
              )}
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(440px,100%),1fr))] gap-3 md:gap-4">
              <MonthChart
                title={t("charts.booksPerMonth")}
                unit={t("charts.books")}
                values={stats.booksPerMonth}
                currentMonth={year === thisYear ? new Date().getMonth() : null}
                monthLabel={(i, month) =>
                  t("charts.monthBooks", {
                    month,
                    count: stats.booksPerMonth[i] ?? 0,
                  })
                }
                onSelectMonth={(month) =>
                  setBar({ kind: "finished", year, month })
                }
              />
              <MonthChart
                title={t("charts.pagesPerMonth")}
                unit={t("charts.pages")}
                values={stats.pagesPerMonth}
                currentMonth={year === thisYear ? new Date().getMonth() : null}
                monthLabel={(i, month) =>
                  t("charts.monthPages", {
                    month,
                    count: stats.pagesPerMonth[i] ?? 0,
                    value: format.number(stats.pagesPerMonth[i] ?? 0),
                  })
                }
                onSelectMonth={(month) =>
                  setBar({ kind: "pages", year, month })
                }
              />
              {listening && (
                <MonthChart
                  title={
                    listening.unit === "hours"
                      ? t("charts.hoursPerMonth")
                      : t("charts.minutesPerMonth")
                  }
                  unit={
                    listening.unit === "hours"
                      ? t("charts.hours")
                      : t("charts.minutes")
                  }
                  values={listening.values}
                  currentMonth={
                    year === thisYear ? new Date().getMonth() : null
                  }
                  monthLabel={(i, month) =>
                    t("charts.monthTime", {
                      month,
                      length: format.length(stats.timePerMonth[i] ?? 0),
                    })
                  }
                  onSelectMonth={(month) =>
                    setBar({ kind: "time", year, month })
                  }
                />
              )}
              <Card title={t("perYear.title")}>
                <PerYear
                  rows={[
                    ...stats.booksPerYear.map((y) => ({
                      label: String(y.year),
                      books: y.books,
                      onSelect: () =>
                        setBar({ kind: "finished", year: y.year }),
                    })),
                    ...(stats.undated
                      ? [
                          {
                            label: t("perYear.undated"),
                            books: stats.undated,
                            onSelect: () => setBar({ kind: "undated" }),
                          },
                        ]
                      : []),
                  ]}
                />
                <p className="text-[13px] text-ink-muted leading-5">
                  {t("perYear.allTime", { count: stats.allTime })}
                  {stats.booksPerYear.some((y) => y.year === thisYear) &&
                    ` ${t("perYear.untilToday", {
                      year: thisYear,
                      date: format.dayMonth(new Date()),
                    })}`}
                </p>
              </Card>
              {stats.byFormat.some((row) => row.format !== null) && (
                <Card title={t("byFormat.title")}>
                  <ByFormat
                    rows={stats.byFormat}
                    onSelect={(chosenFormat, name) =>
                      setBar({
                        kind: "format",
                        year,
                        format: chosenFormat,
                        name,
                      })
                    }
                  />
                </Card>
              )}
              <Card title={t("byGenre.title")}>
                <ByGenre
                  rows={stats.byGenre}
                  year={year}
                  onSelect={(genreId, genre) =>
                    setBar({ kind: "genre", year, genreId, genre })
                  }
                />
              </Card>
            </div>
          </div>
        )
      )}
      {bar && (
        <BooksDialog userId={userId} bar={bar} onClose={() => setBar(null)} />
      )}
      {editingGoal && (
        <GoalDialog
          year={year}
          current={
            stats?.goal
              ? {
                  books: stats.goal.books?.target ?? null,
                  pages: stats.goal.pages?.target ?? null,
                }
              : null
          }
          onClose={() => setEditingGoal(false)}
        />
      )}
    </>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-11 cursor-pointer items-center justify-center rounded-md text-ink hover:bg-sidebar disabled:cursor-default disabled:text-control disabled:hover:bg-transparent md:size-8"
    >
      {children}
    </button>
  );
}

function Tile({
  label,
  value,
  note,
  className,
}: {
  label: string;
  value: string;
  note?: string;
  className?: string;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "flex flex-col rounded-xl border border-border bg-surface px-3.5 py-2.5 md:gap-0.5 md:px-5 md:py-4",
        className,
      )}
    >
      <span
        aria-hidden
        className="text-ink-muted text-xs leading-4 md:text-[13px] md:leading-[18px]"
      >
        {label}
      </span>
      <span className="font-semibold font-serif text-2xl tabular-nums leading-[30px] md:text-[32px] md:leading-10">
        {value}
      </span>
      {note && (
        <span className="text-[13px] text-ink-muted leading-[18px] max-md:hidden">
          {note}
        </span>
      )}
    </section>
  );
}

function ByFormat({
  rows,
  onSelect,
}: {
  rows: { format: ReadFormat | null; books: number }[];
  onSelect: (format: ReadFormat | "none", name: string) => void;
}) {
  const { t } = useTranslation(["statistics", "library"]);
  return (
    <PerYear
      labelClassName={wideLabel}
      rows={rows.map(({ format, books }) => {
        const label = format
          ? t(`library:format.${format}`)
          : t("byFormat.none");
        return {
          id: format ?? "none",
          label,
          books,
          muted: format === null,
          icon: (
            <span className="flex w-[18px] shrink-0">
              {format && (
                <FormatIcon format={format} size={17} strokeWidth={1.8} />
              )}
            </span>
          ),
          onSelect: () => onSelect(format ?? "none", label),
        };
      })}
    />
  );
}

function ByGenre({
  rows,
  year,
  onSelect,
}: {
  rows: { genre: GenreRef | null; books: number }[];
  year: number;
  onSelect: (genreId: string, genre: string) => void;
}) {
  const { t, i18n } = useTranslation(["statistics", "genres"]);
  const genreName = useGenreName();
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  if (rows.length === 0) {
    return (
      <p className="text-[13px] text-ink-muted leading-5">
        {t("byGenre.none", { year })}
      </p>
    );
  }
  return (
    <PerYear
      labelClassName={wideLabel}
      // The server's order (most first, no genre last); ties alphabetically
      // by the names this language shows.
      rows={rows
        .map((row) => ({
          id: row.genre?.id ?? "none",
          label: row.genre ? genreName(row.genre) : t("genres:none"),
          books: row.books,
          none: row.genre === null,
        }))
        .sort(
          (a, b) =>
            Number(a.none) - Number(b.none) ||
            b.books - a.books ||
            collator.compare(a.label, b.label),
        )
        .map((row) => ({
          ...row,
          onSelect: () => onSelect(row.id, row.label),
        }))}
    />
  );
}

function PerYear({
  rows,
  labelClassName = "min-w-10 tabular-nums",
}: {
  rows: {
    id?: string;
    label: string;
    books: number;
    icon?: ReactNode;
    muted?: boolean;
    onSelect: () => void;
  }[];
  labelClassName?: string;
}) {
  const { t } = useTranslation("statistics");
  const max = Math.max(1, ...rows.map((row) => row.books));
  return (
    <dl className="flex flex-col gap-2.5">
      {rows.map((row) => (
        <div
          key={row.id ?? row.label}
          className="group relative flex items-center gap-3"
        >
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
              className={cn(
                "cursor-pointer text-left after:absolute after:inset-x-0 after:-inset-y-[5px]",
                row.icon && "flex items-center gap-2",
              )}
            >
              {row.icon}
              {row.label}
            </button>
          </dt>
          <dd className="flex min-w-0 flex-1 items-center gap-2">
            <span
              aria-hidden
              className={cn(
                "h-5 rounded-r",
                row.muted
                  ? "bg-control group-hover:bg-ink-muted"
                  : "bg-accent group-hover:bg-accent-hover",
              )}
              style={{ width: `${(row.books / max) * 88}%` }}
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
