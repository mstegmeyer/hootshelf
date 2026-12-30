import { type ReadFormat, readFormats } from "@hootshelf/core";

/** The bar whose books the statistics sheet shows; a `month` is 1 to 12. */
export type Bar =
  | { kind: "finished"; year: number; month?: number }
  | { kind: "genre"; year: number; genreId: string; genre: string }
  | {
      kind: "format";
      year: number;
      format: ReadFormat | "none";
      name: string;
    }
  | { kind: "undated" }
  | { kind: "pages" | "time"; year: number; month: number };

const isMonth = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 12;

/**
 * The bar in the sheet's parameter, which a link from outside the app can
 * set to anything; null when it is not one.
 */
export function parseBar(param: unknown): Bar | null {
  if (typeof param !== "string") return null;
  let value: unknown;
  try {
    value = JSON.parse(param);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { kind, year, month, genreId, genre, format, name } = value as Record<
    string,
    unknown
  >;
  if (kind === "undated") return { kind };
  if (typeof year !== "number" || !Number.isInteger(year)) return null;
  switch (kind) {
    case "finished":
      if (month === undefined) return { kind, year };
      return isMonth(month) ? { kind, year, month } : null;
    case "genre":
      return typeof genreId === "string" && typeof genre === "string"
        ? { kind, year, genreId, genre }
        : null;
    case "format": {
      const known = [...readFormats, "none" as const].find((f) => f === format);
      return known && typeof name === "string"
        ? { kind, year, format: known, name }
        : null;
    }
    case "pages":
    case "time":
      return isMonth(month) ? { kind, year, month } : null;
    default:
      return null;
  }
}
