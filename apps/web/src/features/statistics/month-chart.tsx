import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { Card } from "./card";

/** What a month is wide at the chart's narrowest, beside another on a tablet. */
const charactersPerMonth = 2.5;

/** A round axis maximum whose half, the middle grid line, is whole too. */
function axisTop(max: number) {
  for (let scale = 1; ; scale *= 10) {
    for (const n of [2, 4, 6, 8, 10, 12, 16]) {
      if (n * scale >= max) return n * scale;
    }
  }
}

export const months = Array.from(
  { length: 12 },
  (_, month) => new Date(2000, month),
);

type Months = {
  /** Names the table. */
  title: string;
  unit: string;
  values: number[];
  currentMonth: number | null;
  monthLabel: (month: number, name: string) => string;
  onSelectMonth: (month: number) => void;
};

/**
 * Thin bars per month, or a table of them. Only the highest months and the
 * current one carry a number; the table shows all of them. Each month with a
 * bar is a button, in the chart and in the table, named by `monthLabel`, which
 * gets the month from 0 and its name; `onSelectMonth` gets it from 1 to 12.
 */
export function MonthBars({
  title,
  unit,
  values,
  currentMonth,
  monthLabel,
  onSelectMonth,
  asTable,
  barClass = "bg-accent group-hover:bg-accent-hover",
  write,
}: Months & {
  asTable: boolean;
  barClass?: string;
  /** How a month's value reads, on its bar and in the table. */
  write?: (month: number) => string;
}) {
  const { t } = useTranslation("statistics");
  const format = useFormat();
  const buttonLabel = (i: number) =>
    monthLabel(i, format.month(months[i] ?? new Date()));
  const max = Math.max(...values);
  const top = axisTop(max);
  const text = (i: number) => write?.(i) ?? format.number(values[i] ?? 0);
  // The highest months and then the current one, where their numbers have room.
  const labelled: number[] = [];
  const highest = [...values.keys()].filter((i) => values[i] === max);
  for (const i of [...highest, currentMonth]) {
    if (i === null || (values[i] ?? 0) === 0) continue;
    const hasRoom = (other: number) =>
      Math.abs(other - i) * charactersPerMonth >=
      Math.max(text(other).length, text(i).length);
    if (labelled.every(hasRoom)) labelled.push(i);
  }

  return (
    <>
      {asTable ? (
        <table aria-label={title} className="w-full text-sm leading-5">
          <thead>
            <tr className="text-ink-muted text-xs">
              <th scope="col" className="py-1.5 text-left font-semibold">
                {t("charts.month")}
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                {unit}
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((month, i) => (
              <tr key={month.getMonth()} className="border-border border-t">
                <td className="py-1.5">
                  {(values[i] ?? 0) > 0 ? (
                    <button
                      type="button"
                      aria-label={buttonLabel(i)}
                      onClick={() => onSelectMonth(i + 1)}
                      className="cursor-pointer text-accent hover:text-accent-hover"
                    >
                      {format.month(month)}
                    </button>
                  ) : (
                    format.month(month)
                  )}
                </td>
                <td className="py-1.5 text-right tabular-nums">{text(i)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative ml-8 md:ml-11">
          {[0, 50, 100].map((at) => (
            <div
              aria-hidden
              key={at}
              className="absolute inset-x-0"
              style={{ top: `${at}%` }}
            >
              <div
                className={at === 100 ? "h-px bg-control" : "h-px bg-border"}
              />
              <span className="absolute -top-2 -left-8 w-6 text-right text-[11px] text-ink-muted leading-4 md:-left-11 md:-top-[9px] md:w-9 md:text-xs md:leading-[18px]">
                {format.number((top * (100 - at)) / 100)}
              </span>
            </div>
          ))}
          <div className="relative flex h-[110px] md:h-[180px]">
            {values.map((value, i) => {
              const column = (
                <>
                  {labelled.includes(i) && (
                    <span className="whitespace-nowrap font-semibold text-[11px] text-ink leading-[14px] md:text-xs md:leading-4">
                      {text(i)}
                    </span>
                  )}
                  <div
                    className={cn(
                      "w-3 shrink-0 rounded-t transition-[height] duration-(--d-settle) ease-settle md:w-5",
                      barClass,
                    )}
                    style={{ height: `${(value / top) * 100}%` }}
                  />
                </>
              );
              const className =
                "flex min-w-0 flex-1 flex-col items-center justify-end gap-[3px] md:gap-1";
              // One element for every month, so that a bar grows from what it was.
              return (
                <button
                  key={months[i]?.getMonth()}
                  type="button"
                  aria-label={buttonLabel(i)}
                  aria-hidden={value === 0 || undefined}
                  disabled={value === 0}
                  onClick={() => onSelectMonth(i + 1)}
                  className={cn(
                    className,
                    "group rounded-t enabled:cursor-pointer",
                  )}
                >
                  {column}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {!asTable && (
        <div aria-hidden className="-mt-2 ml-8 flex md:-mt-3 md:ml-11">
          {months.map((month) => (
            <span
              key={month.getMonth()}
              className="min-w-0 flex-1 text-center text-[11px] text-ink-muted leading-4 md:text-xs md:leading-[18px]"
            >
              <span className="md:hidden">{format.month(month, "narrow")}</span>
              <span className="max-md:hidden">
                {format.month(month, "short")}
              </span>
            </span>
          ))}
        </div>
      )}
    </>
  );
}

export function MonthChart(props: Months) {
  const { t } = useTranslation("statistics");
  const [asTable, setAsTable] = useState(false);

  return (
    <Card
      title={props.title}
      action={
        <button
          type="button"
          onClick={() => setAsTable(!asTable)}
          className="h-8 cursor-pointer px-2 font-semibold text-[13px] text-accent hover:text-accent-hover"
        >
          {asTable ? t("charts.viewAsChart") : t("charts.viewAsTable")}
        </button>
      }
    >
      <MonthBars {...props} asTable={asTable} />
    </Card>
  );
}
