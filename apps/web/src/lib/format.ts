import { toParts } from "@hootshelf/core";
import { useTranslation } from "react-i18next";

/**
 * A day and its month, such as "March 3" or "3. März", in the given locale.
 */
export function formatDayMonth(locale: string | undefined, value: Date) {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
  }).format(value);
}

/** Formatters for the active language. */
export function useFormat() {
  const { i18n, t } = useTranslation("common");
  const locale = i18n.resolvedLanguage;
  return {
    date: (value: number | Date) =>
      new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(value),
    /** The month's name, such as "March", "Mar" or "M". */
    month: (value: Date, style: "long" | "short" | "narrow" = "long") =>
      new Intl.DateTimeFormat(locale, { month: style }).format(value),
    /** A month with its year, such as "March 2026". */
    monthYear: (value: Date) =>
      new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
      }).format(value),
    /** A day and its month, such as "March 3". */
    dayMonth: (value: Date) => formatDayMonth(locale, value),
    number: (value: number) => new Intl.NumberFormat(locale).format(value),
    /** A share of 1 as a whole percentage, rounded down. */
    percent: (share: number) =>
      new Intl.NumberFormat(locale, { style: "percent" }).format(
        Math.floor(share * 100) / 100,
      ),
    /** Items joined as "a, b and c". */
    list: (items: string[]) =>
      new Intl.ListFormat(locale, { type: "conjunction" }).format(items),
    fileSize: (bytes: number) =>
      new Intl.NumberFormat(locale, {
        style: "unit",
        unit: bytes < 1_000_000 ? "kilobyte" : "megabyte",
        maximumFractionDigits: 1,
      }).format(bytes < 1_000_000 ? bytes / 1000 : bytes / 1_000_000),
    /** A length or an amount of listening, in hours and minutes. */
    length: (ms: number) => {
      const { hours, minutes } = toParts(ms);
      return hours === 0
        ? t("duration.minutes", { minutes })
        : t("duration.hoursMinutes", { hours, minutes });
    },
    /** The name of a BCP 47 language; a code Intl rejects stays as it is. */
    language: (code: string) => {
      try {
        return new Intl.DisplayNames(locale, { type: "language" }).of(code);
      } catch {
        return code;
      }
    },
  };
}
