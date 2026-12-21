import { maxReviewNote, normalizeIsbn } from "@hootshelf/core";
import { ApiError } from "../../api/errors.ts";
import type { ReadingStatus } from "../books/service.ts";
import { parseCsv } from "./csv.ts";

export const importSources = ["goodreads", "storygraph"] as const;
export type ImportSource = (typeof importSources)[number];

export const unreadableFields = ["dates", "pages", "rating"] as const;
export type UnreadableField = (typeof unreadableFields)[number];

export type ParsedRow = {
  /** 1-based data row index in the CSV (first book row is 1). */
  line: number;
  title: string;
  authors: string[];
  isbns: string[];
  pageCount: number | null;
  publishedYear: number | null;
  status: ReadingStatus;
  startedOn: string | null;
  endedOn: string | null;
  rating: number | null;
  note: string | null;
  /** Cells that had text in the file but could not be read. */
  unreadable: UnreadableField[];
};

export type ParsedImport = {
  source: ImportSource;
  rows: ParsedRow[];
  /** Rows with other cells but no title, which are left out of `rows`. */
  skippedRows: number;
};

const DATE_PATTERN = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/;
const RANGE_PATTERN =
  /^(\d{4}[/-]\d{1,2}[/-]\d{1,2})?\s*-\s*(\d{4}[/-]\d{1,2}[/-]\d{1,2})?$/;

/** Parses `YYYY/MM/DD` or `YYYY-MM-DD` into a valid `YYYY-MM-DD` calendar day. */
export function parseCalendarDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const match = DATE_PATTERN.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Unwraps Goodreads' Excel-safe ISBN cells (`="9780441013593"`, `=""`) and
 * normalises to ISBN-13.
 */
function parseIsbnCell(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^=+/, "")
    .replace(/^["']+|["']+$/g, "")
    .trim();
  if (!cleaned) return null;
  return normalizeIsbn(cleaned);
}

function parseRating(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.min(5, Math.max(1, Math.round(value)));
}

function hasText(raw: string | undefined): boolean {
  return raw !== undefined && raw.trim() !== "";
}

function unreadableRating(raw: string | undefined): boolean {
  return hasText(raw) && !Number.isFinite(Number(raw?.trim()));
}

function unreadablePages(raw: string | undefined): boolean {
  return hasText(raw) && raw?.trim() !== "0" && parsePositiveInt(raw) === null;
}

function unreadableFieldsOf(flags: Record<UnreadableField, boolean>) {
  return unreadableFields.filter((field) => flags[field]);
}

function parseNote(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/<br\s*\/?>/gi, "\n").trim();
  if (!cleaned) return null;
  return cleaned.length > maxReviewNote
    ? cleaned.slice(0, maxReviewNote)
    : cleaned;
}

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function parseYear(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^-?\d{1,4}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isInteger(value) && value >= 1 && value <= 9999 ? value : null;
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function parseGoodreadsStatus(
  shelf: string | undefined,
  endedOn: string | null,
): ReadingStatus {
  switch (shelf?.trim().toLowerCase()) {
    case "read":
      return "read";
    case "currently-reading":
      return "reading";
    case "to-read":
      return "want";
    default:
      return endedOn ? "read" : "want";
  }
}

function parseStoryGraphStatus(
  raw: string | undefined,
  endedOn: string | null,
): ReadingStatus {
  switch (raw?.trim().toLowerCase()) {
    case "read":
      return "read";
    case "currently-reading":
      return "reading";
    case "to-read":
      return "want";
    case "did-not-finish":
      return "abandoned";
    default:
      return endedOn ? "read" : "want";
  }
}

function parseStoryGraphDates(
  datesRead: string | undefined,
  lastDateRead: string | undefined,
  status: ReadingStatus,
): { startedOn: string | null; endedOn: string | null } {
  let startedOn: string | null = null;
  let endedOn: string | null = null;

  if (datesRead) {
    const entries = datesRead
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const latest = entries[entries.length - 1];
    if (latest) {
      const range = RANGE_PATTERN.exec(latest);
      if (range) {
        startedOn = parseCalendarDate(range[1]);
        endedOn = parseCalendarDate(range[2]);
      } else {
        const single = parseCalendarDate(latest);
        if (single) {
          if (status === "reading") startedOn = single;
          else endedOn = single;
        }
      }
    }
  }

  if (!endedOn && (status === "read" || status === "abandoned")) {
    endedOn = parseCalendarDate(lastDateRead);
  }
  if (startedOn && endedOn && endedOn < startedOn) {
    startedOn = null;
  }

  return { startedOn, endedOn };
}

function detectSource(headers: Map<string, number>): ImportSource | null {
  const has = (name: string) => headers.has(name);
  if (has("title") && has("author") && has("exclusive shelf")) {
    return "goodreads";
  }
  if (has("title") && has("authors") && has("read status")) {
    return "storygraph";
  }
  return null;
}

/**
 * Parses a Goodreads or StoryGraph CSV export. Throws 400
 * `unsupported_import_format` when the header row matches neither format.
 */
export function parseReadingCsv(csv: string): ParsedImport {
  const grid = parseCsv(csv);
  const headerRow = grid[0];
  if (!headerRow || headerRow.length === 0) {
    throw new ApiError(
      400,
      "unsupported_import_format",
      "The file is not a recognised Goodreads or StoryGraph CSV export",
    );
  }

  const headers = new Map<string, number>();
  headerRow.forEach((cell, index) => {
    const key = cell.trim().toLowerCase();
    if (key && !headers.has(key)) headers.set(key, index);
  });

  const source = detectSource(headers);
  if (!source) {
    throw new ApiError(
      400,
      "unsupported_import_format",
      "The file is not a recognised Goodreads or StoryGraph CSV export",
    );
  }

  const cell = (row: string[], name: string) => {
    const idx = headers.get(name);
    return idx === undefined ? undefined : row[idx];
  };

  const rows: ParsedRow[] = [];
  let skippedRows = 0;

  for (let i = 1; i < grid.length; i++) {
    const row = grid[i];
    if (!row || row.every((value) => value.trim() === "")) continue;

    const title = cell(row, "title")?.trim() ?? "";
    if (!title) {
      skippedRows += 1;
      continue;
    }

    if (source === "goodreads") {
      const primary = cell(row, "author")?.trim() ?? "";
      const additional = (cell(row, "additional authors") ?? "")
        .split(",")
        .map((a) => a.trim());
      const authors = uniqueStrings([primary, ...additional]);
      const isbns = uniqueStrings(
        [
          parseIsbnCell(cell(row, "isbn13")),
          parseIsbnCell(cell(row, "isbn")),
        ].filter((v): v is string => v !== null),
      );
      const endedOn = parseCalendarDate(cell(row, "date read"));
      const status = parseGoodreadsStatus(
        cell(row, "exclusive shelf"),
        endedOn,
      );
      const canReview = status === "read" || status === "abandoned";
      const pageCount = parsePositiveInt(cell(row, "number of pages"));
      const publishedYear =
        parseYear(cell(row, "year published")) ??
        parseYear(cell(row, "original publication year"));

      rows.push({
        line: i,
        title,
        authors,
        isbns,
        pageCount,
        publishedYear,
        status,
        startedOn: null,
        endedOn: status === "want" ? null : endedOn,
        rating: canReview ? parseRating(cell(row, "my rating")) : null,
        note: canReview ? parseNote(cell(row, "my review")) : null,
        unreadable: unreadableFieldsOf({
          dates:
            status !== "want" &&
            hasText(cell(row, "date read")) &&
            endedOn === null,
          pages: unreadablePages(cell(row, "number of pages")),
          rating: canReview && unreadableRating(cell(row, "my rating")),
        }),
      });
    } else {
      const authors = uniqueStrings(
        (cell(row, "authors") ?? "").split(",").map((a) => a.trim()),
      );
      const isbn = parseIsbnCell(cell(row, "isbn/uid"));
      const isbns = isbn ? [isbn] : [];
      const rawLast = parseCalendarDate(cell(row, "last date read"));
      const status = parseStoryGraphStatus(cell(row, "read status"), rawLast);
      const { startedOn, endedOn } = parseStoryGraphDates(
        cell(row, "dates read"),
        cell(row, "last date read"),
        status,
      );
      const canReview = status === "read" || status === "abandoned";

      rows.push({
        line: i,
        title,
        authors,
        isbns,
        pageCount: null,
        publishedYear: null,
        status,
        startedOn: status === "want" ? null : startedOn,
        endedOn: status === "want" || status === "reading" ? null : endedOn,
        rating: canReview ? parseRating(cell(row, "star rating")) : null,
        note: canReview ? parseNote(cell(row, "review")) : null,
        unreadable: unreadableFieldsOf({
          dates:
            status !== "want" &&
            (hasText(cell(row, "dates read")) ||
              hasText(cell(row, "last date read"))) &&
            startedOn === null &&
            endedOn === null,
          pages: false,
          rating: canReview && unreadableRating(cell(row, "star rating")),
        }),
      });
    }
  }

  return { source, rows, skippedRows };
}
