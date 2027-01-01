import { fromIsoDate, toParts } from "@hootshelf/core";
import { useTranslation } from "react-i18next";

/** Whether a moment falls on the phone's today. */
export const isToday = (value: number) =>
  new Date(value).toDateString() === new Date().toDateString();

/**
 * Formatters for the interface language, as the web's `useFormat`. Hermes
 * has no `Intl.DisplayNames` and no `Intl.ListFormat`, and its NumberFormat
 * ignores `maximumFractionDigits`.
 */
export function useFormat() {
  const { t, i18n } = useTranslation(["common", "books"]);
  const locale = i18n.resolvedLanguage;
  const date = (value: number | Date) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(value);
  const dayMonth = (value: Date) =>
    new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(
      value,
    );
  const month = (value: number, style: "long" | "narrow") =>
    new Intl.DateTimeFormat(locale, { month: style }).format(
      new Date(2000, value),
    );
  const monthYear = (value: string) =>
    new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(
      fromIsoDate(value),
    );
  const isSameYear = (value: string, today: string) =>
    value.slice(0, 4) === today.slice(0, 4);
  return {
    date,
    number: (value: number) => new Intl.NumberFormat(locale).format(value),
    /** A date as day and month ("14 March"). */
    dayMonth,
    /** The name of a month, counted from 0. */
    month,
    /** A `YYYY-MM-DD` day. */
    day: (value: string) => date(fromIsoDate(value)),
    /** The same, without the year where that is `today`'s. */
    shortDay: (value: string, today: string) =>
      (isSameYear(value, today) ? dayMonth : date)(fromIsoDate(value)),
    time: (value: number | Date) =>
      new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(value),
    dateTime: (value: number | Date) =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(value),
    /** A `YYYY-MM-DD` day as month and year ("March 2019"). */
    monthYear,
    /** The month of a `YYYY-MM-DD` day, with the year where it is not `today`'s. */
    shortMonth: (value: string, today: string) =>
      isSameYear(value, today)
        ? month(Number(value.slice(5, 7)) - 1, "long")
        : monthYear(value),
    fileSize: (bytes: number) => {
      const value = bytes < 1_000_000 ? bytes / 1000 : bytes / 1_000_000;
      return new Intl.NumberFormat(locale, {
        style: "unit",
        unit: bytes < 1_000_000 ? "kilobyte" : "megabyte",
      }).format(Math.round(value * 10) / 10);
    },
    /** A length or an amount of listening, in hours and minutes. */
    length: (ms: number) => {
      const { hours, minutes } = toParts(ms);
      return hours === 0
        ? t("duration.minutes", { minutes })
        : t("duration.hoursMinutes", { hours, minutes });
    },
    /** The name of a BCP 47 language, or the code where there is none. */
    language: (code: string) => {
      const names: Record<string, string> = t("books:languages", {
        returnObjects: true,
      });
      if (Object.hasOwn(names, code)) return names[code];
      try {
        return (
          new Intl.DisplayNames(locale, { type: "language" }).of(code) ?? code
        );
      } catch {
        return code;
      }
    },
    list: (items: string[]) =>
      typeof Intl.ListFormat === "function"
        ? new Intl.ListFormat(locale).format(items)
        : items.join(", "),
  };
}
