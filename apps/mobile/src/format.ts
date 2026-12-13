import { useTranslation } from "react-i18next";
import { toParts } from "./data/duration.ts";

/** A `YYYY-MM-DD` day as a local date. */
export function fromIsoDate(value: string) {
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

const pad = (value: number) => String(value).padStart(2, "0");

/** A local date as `YYYY-MM-DD`. */
export const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Whether a moment falls on the phone's today. */
export const isToday = (value: number) =>
  new Date(value).toDateString() === new Date().toDateString();

/**
 * Formatters for the interface language, as the web's `useFormat`. Hermes
 * has no `Intl.DisplayNames` and no `Intl.ListFormat`, and its NumberFormat
 * ignores `maximumFractionDigits`.
 */
export function useFormat() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage;
  const date = (value: number | Date) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(value);
  return {
    date,
    number: (value: number) => new Intl.NumberFormat(locale).format(value),
    /** A date as day and month ("14 March"). */
    dayMonth: (value: Date) =>
      new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(
        value,
      ),
    /** The name of a month, counted from 0. */
    month: (month: number, style: "long" | "narrow") =>
      new Intl.DateTimeFormat(locale, { month: style }).format(
        new Date(2000, month),
      ),
    /** A `YYYY-MM-DD` day. */
    day: (value: string) => date(fromIsoDate(value)),
    time: (value: number | Date) =>
      new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(value),
    dateTime: (value: number | Date) =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(value),
    /** A `YYYY-MM-DD` day as month and year ("March 2019"). */
    monthYear: (value: string) =>
      new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
      }).format(fromIsoDate(value)),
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
      try {
        return new Intl.DisplayNames(locale, { type: "language" }).of(code);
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
