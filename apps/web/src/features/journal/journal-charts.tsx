import { listeningChart, perDayDisplay } from "@hootshelf/core";
import { BookOpen, ChartNoAxesColumn, Headphones, List } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import { MonthBars, months } from "../statistics/month-chart";
import type { Bar } from "../statistics/queries";
import { JournalSection } from "./journal-section";
import type { Journal } from "./queries";
import { useCounted } from "./use-counted";

const minuteMs = 60_000;

const highest = (values: number[]) => values.indexOf(Math.max(...values));

/** What was read and listened to in a year, each only where there is something. */
export function ReadingFigures({
  statistics,
  year,
  thisMonth,
  onShow,
}: {
  statistics: Journal["statistics"];
  year: number;
  /** 1 to 12 in the running year. */
  thisMonth: number | undefined;
  onShow: (bar: Bar) => void;
}) {
  const { t } = useTranslation(["journal", "statistics", "common"]);
  const format = useFormat();
  const [asTable, setAsTable] = useState(false);
  const { pagesRead, pagesPerDay, pagesPerMonth } = statistics;
  const { timeListened, timePerDay, timePerMonth } = statistics;
  const listening = listeningChart(timePerMonth);
  const hasRead = pagesRead > 0;
  if (!hasRead && !listening) return null;

  const month = (values: number[]) =>
    format.month(months[highest(values)] ?? new Date());
  const currentMonth = thisMonth === undefined ? null : thisMonth - 1;
  return (
    <JournalSection
      title={t(
        hasRead && listening
          ? "figures.title"
          : hasRead
            ? "figures.reading"
            : "figures.listening",
      )}
      action={
        <Button
          variant="ghost"
          size="small"
          onClick={() => setAsTable(!asTable)}
        >
          {asTable ? (
            <ChartNoAxesColumn aria-hidden size={16} />
          ) : (
            <List aria-hidden size={16} />
          )}
          {t(asTable ? "figures.showCharts" : "figures.showNumbers")}
        </Button>
      }
    >
      <div className="grid items-start gap-8 md:grid-cols-2">
        {hasRead && (
          <Figure
            icon={<BookOpen aria-hidden size={20} />}
            value={pagesRead}
            write={format.number}
            words={t("figures.pagesRead", { count: pagesRead })}
            detail={
              perDayDisplay(pagesRead, pagesPerDay, 1) === "underOne"
                ? t("figures.pagesPerDayUnderOne", {
                    month: month(pagesPerMonth),
                  })
                : t("figures.pagesPerDay", {
                    value: format.number(pagesPerDay),
                    month: month(pagesPerMonth),
                  })
            }
            chart={t("statistics:charts.pagesPerMonth")}
          >
            <MonthBars
              title={t("statistics:charts.pagesPerMonth")}
              unit={t("statistics:charts.pages")}
              values={pagesPerMonth}
              asTable={asTable}
              currentMonth={currentMonth}
              barClass="bg-read"
              monthLabel={(i, name) =>
                t("statistics:charts.monthPages", {
                  month: name,
                  count: pagesPerMonth[i] ?? 0,
                  value: format.number(pagesPerMonth[i] ?? 0),
                })
              }
              onSelectMonth={(month) => onShow({ kind: "pages", year, month })}
            />
          </Figure>
        )}
        {listening && (
          <Figure
            icon={<Headphones aria-hidden size={20} />}
            value={timeListened}
            write={format.length}
            words={t("figures.listened")}
            detail={
              perDayDisplay(timeListened, timePerDay, minuteMs) === "underOne"
                ? t("figures.timePerDayUnderOne", {
                    month: month(timePerMonth),
                  })
                : t("figures.timePerDay", {
                    value: format.length(timePerDay),
                    month: month(timePerMonth),
                  })
            }
            chart={t(
              listening.unit === "hours"
                ? "statistics:charts.hoursPerMonth"
                : "statistics:charts.minutesPerMonth",
            )}
          >
            <MonthBars
              title={t(
                listening.unit === "hours"
                  ? "statistics:charts.hoursPerMonth"
                  : "statistics:charts.minutesPerMonth",
              )}
              unit={t(
                listening.unit === "hours"
                  ? "statistics:charts.hours"
                  : "statistics:charts.minutes",
              )}
              values={listening.values}
              asTable={asTable}
              currentMonth={currentMonth}
              barClass="bg-heard"
              write={(i) => format.length(timePerMonth[i] ?? 0)}
              monthLabel={(i, name) =>
                t("statistics:charts.monthTime", {
                  month: name,
                  length: format.length(timePerMonth[i] ?? 0),
                })
              }
              onSelectMonth={(month) => onShow({ kind: "time", year, month })}
            />
          </Figure>
        )}
      </div>
    </JournalSection>
  );
}

function Figure({
  icon,
  value,
  write,
  words,
  detail,
  chart,
  children,
}: {
  icon: ReactNode;
  value: number;
  write: (value: number) => string;
  /** What follows the number. */
  words: string;
  detail: string;
  /** Names the chart. */
  chart: string;
  children: ReactNode;
}) {
  const [counted = value] = useCounted([value]);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div>
        <p className="flex items-center gap-2">
          {icon}
          <span>
            <b className="font-[560] font-serif text-3xl tabular-nums">
              {write(counted)}
            </b>{" "}
            {words}
          </span>
        </p>
        <p className="text-ink-muted text-sm leading-5">{detail}</p>
      </div>
      <fieldset aria-label={chart} className="m-0 min-w-0 border-0 p-0">
        {children}
      </fieldset>
    </div>
  );
}
