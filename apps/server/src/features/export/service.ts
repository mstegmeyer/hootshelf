import { dayIn, clock as formatClock } from "@hootshelf/core";
import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import {
  book,
  bookFile,
  bookIdentifier,
  contact,
  copy,
  genre,
  loan,
  reading,
} from "../../db/schema.ts";
import { locationPaths } from "../locations/service.ts";
import { latestEntry } from "../reading/share.ts";

const UTF8_BOM = "\uFEFF";

const libraryHeader = [
  "Title",
  "Subtitle",
  "Authors",
  "ISBNs",
  "Year",
  "Pages",
  "Language",
  "Genre",
  "Format",
  "Location",
  "Lent to",
  "Added",
] as const;

const readingHeader = [
  "Title",
  "Authors",
  "Status",
  "Started",
  "Finished",
  "Pages",
  "Last progress",
] as const;

/**
 * Spreadsheets run a text cell that starts with one of these as a formula
 * (CSV injection), so the cell gets a leading apostrophe to keep it text.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

function neutralFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function toCsv(header: readonly string[], rows: string[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return `${UTF8_BOM}${lines.join("\r\n")}\r\n`;
}

/** Today in the client's time zone (UTC without one), for the file name. */
export function exportDate(clock: Clock, timeZone?: string): string {
  return dayIn(clock.now(), timeZone);
}

/**
 * Exports the household's catalogue as UTF-8 CSV with BOM: one row per
 * physical copy and one row per e-book or audiobook file, dated in the
 * client's time zone (UTC without one).
 */
export function exportLibraryCsv(db: Db, timeZone?: string): string {
  const paths = locationPaths(db);

  const genresById = new Map<string, string>(
    db
      .select({ id: genre.id, name: genre.name, key: genre.key })
      .from(genre)
      .all()
      .map((g) => [g.id, g.name ?? g.key ?? ""]),
  );

  const isbnsByBook = new Map<string, string[]>();
  for (const row of db
    .select({ bookId: bookIdentifier.bookId, isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .orderBy(asc(bookIdentifier.isbn13))
    .all()) {
    const list = isbnsByBook.get(row.bookId) ?? [];
    list.push(row.isbn13);
    isbnsByBook.set(row.bookId, list);
  }

  const lentToByCopy = new Map<string, string>(
    db
      .select({ copyId: loan.copyId, contactName: contact.name })
      .from(loan)
      .innerJoin(contact, eq(contact.id, loan.contactId))
      .where(
        and(
          eq(loan.direction, "lent"),
          isNull(loan.endedOn),
          isNotNull(loan.copyId),
        ),
      )
      .all()
      .flatMap((row) => (row.copyId ? [[row.copyId, row.contactName]] : [])),
  );

  const copies = db
    .select({
      itemId: copy.id,
      bookId: book.id,
      foldedTitle: book.foldedTitle,
      title: book.title,
      subtitle: book.subtitle,
      authors: book.authors,
      publishedYear: book.publishedYear,
      pageCount: book.pageCount,
      language: book.language,
      genreId: book.genreId,
      format: copy.format,
      locationId: copy.locationId,
      createdAt: copy.createdAt,
    })
    .from(copy)
    .innerJoin(book, eq(book.id, copy.bookId))
    .all()
    .map((row) => ({ ...row, kind: 0 as const }));

  const files = db
    .select({
      itemId: bookFile.id,
      bookId: book.id,
      foldedTitle: book.foldedTitle,
      title: book.title,
      subtitle: book.subtitle,
      authors: book.authors,
      publishedYear: book.publishedYear,
      pageCount: book.pageCount,
      language: book.language,
      genreId: book.genreId,
      format: bookFile.format,
      createdAt: bookFile.createdAt,
    })
    .from(bookFile)
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .all()
    .map((row) => ({ ...row, locationId: null, kind: 1 as const }));

  const items = [...copies, ...files].sort(
    (a, b) =>
      a.foldedTitle.localeCompare(b.foldedTitle) ||
      a.bookId.localeCompare(b.bookId) ||
      a.kind - b.kind ||
      a.createdAt - b.createdAt ||
      a.itemId.localeCompare(b.itemId),
  );

  const rows = items.map((item) => [
    neutralFormula(item.title),
    neutralFormula(item.subtitle ?? ""),
    neutralFormula(item.authors.join("; ")),
    (isbnsByBook.get(item.bookId) ?? []).join("; "),
    item.publishedYear != null ? String(item.publishedYear) : "",
    item.pageCount != null ? String(item.pageCount) : "",
    neutralFormula(item.language ?? ""),
    neutralFormula(item.genreId ? (genresById.get(item.genreId) ?? "") : ""),
    item.format ?? "",
    neutralFormula(
      item.locationId ? (paths.get(item.locationId)?.join(" / ") ?? "") : "",
    ),
    neutralFormula(
      item.kind === 0 ? (lentToByCopy.get(item.itemId) ?? "") : "",
    ),
    dayIn(item.createdAt, timeZone),
  ]);

  return toCsv(libraryHeader, rows);
}

/**
 * Exports the signed-in user's reading history as UTF-8 CSV with BOM.
 */
export function exportReadingCsv(db: Db, userId: string): string {
  const entries = db
    .select({
      title: book.title,
      authors: book.authors,
      status: reading.status,
      startedOn: reading.startedOn,
      endedOn: reading.endedOn,
      pageCount: book.pageCount,
      latestPage: latestEntry.page,
      latestTime: latestEntry.time,
    })
    .from(reading)
    .innerJoin(book, eq(book.id, reading.bookId))
    .where(eq(reading.userId, userId))
    .orderBy(desc(reading.createdAt), desc(reading.id))
    .all();

  const rows = entries.map((entry) => [
    neutralFormula(entry.title),
    neutralFormula(entry.authors.join("; ")),
    entry.status,
    entry.startedOn ?? "",
    entry.endedOn ?? "",
    entry.pageCount != null ? String(entry.pageCount) : "",
    entry.latestPage != null
      ? String(entry.latestPage)
      : entry.latestTime != null
        ? formatClock(entry.latestTime)
        : "",
  ]);

  return toCsv(readingHeader, rows);
}
