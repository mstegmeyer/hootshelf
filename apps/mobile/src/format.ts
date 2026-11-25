import { useTranslation } from "react-i18next";

/** A `YYYY-MM-DD` day as a local date. */
export function fromIsoDate(value: string) {
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Formatters for the interface language, as the web's `useFormat`. Hermes
 * has no `Intl.DisplayNames` and no `Intl.ListFormat`, and its NumberFormat
 * ignores `maximumFractionDigits`.
 */
export function useFormat() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage;
  const date = (value: number | Date) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(value);
  return {
    date,
    /** A `YYYY-MM-DD` day. */
    day: (value: string) => date(fromIsoDate(value)),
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
