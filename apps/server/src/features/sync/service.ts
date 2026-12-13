import { createHash } from "node:crypto";
import { asc, getTableColumns, isNotNull, ne, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import {
  account,
  audioChapter,
  audioTrack,
  book,
  bookFile,
  bookIdentifier,
  contact,
  copy,
  genre,
  loan,
  location,
  meta,
  reading,
  readingPosition,
  readingProgress,
  session,
  user,
  verification,
} from "../../db/schema.ts";

type SyncValue = string | number | boolean | null | string[];

type ColumnName<T extends SQLiteTable> = keyof T["_"]["columns"] & string;
type Source = SQLiteTable & { id: AnySQLiteColumn };

const exported = <T extends Source>(
  source: T,
  columns: ColumnName<T>[],
  where?: SQL,
) => {
  const all = getTableColumns(source);
  const selection = Object.fromEntries(
    columns.map((name) => [name, all[name]]),
  ) as Record<string, AnySQLiteColumn>;
  return { source, columns: columns as string[], selection, where };
};

const bookColumns: ColumnName<typeof book>[] = [
  "id",
  "title",
  "subtitle",
  "authors",
  "sortKey",
  // The phone's SQLite cannot fold text either, so it searches and sorts
  // by the server's folded copies.
  "foldedTitle",
  "foldedSortKey",
  "foldedSearchText",
  "description",
  "pageCount",
  "publishedYear",
  "language",
  "coverPath",
  "metadataSource",
  "genreId",
  "createdAt",
  "createdBy",
];

const bookFileColumns: ColumnName<typeof bookFile>[] = [
  "id",
  "bookId",
  "format",
  "path",
  "size",
  "isProtected",
  "createdAt",
  "createdBy",
];

const progressColumns: ColumnName<typeof readingProgress>[] = [
  "id",
  "readingId",
  "date",
  "page",
];

/**
 * What phones get, by format. Phones that have not updated keep asking for an
 * older format, so each one is a projection chosen column by column, never
 * the tables as they happen to be.
 */
const format1: Record<string, ReturnType<typeof exported>> = {
  member: exported(user, ["id", "name"]),
  genre: exported(genre, ["id", "key", "name"]),
  book: exported(book, bookColumns),
  bookIdentifier: exported(bookIdentifier, ["id", "bookId", "isbn13", "label"]),
  location: exported(location, ["id", "parentId", "name", "position"]),
  copy: exported(copy, [
    "id",
    "bookId",
    "locationId",
    "format",
    "note",
    "createdAt",
    "createdBy",
  ]),
  bookFile: exported(
    bookFile,
    bookFileColumns,
    // A phone on format 1 does not know the audio format.
    ne(bookFile.format, "audio"),
  ),
  contact: exported(contact, ["id", "name"]),
  loan: exported(loan, [
    "id",
    "direction",
    "bookId",
    "copyId",
    "contactId",
    "startedOn",
    "endedOn",
    "note",
  ]),
  reading: exported(reading, [
    "id",
    "userId",
    "bookId",
    "status",
    "startedOn",
    "endedOn",
    "createdAt",
  ]),
  readingProgress: exported(
    readingProgress,
    progressColumns,
    // A phone on format 1 has no column for a time.
    isNotNull(readingProgress.page),
  ),
};

export const formats: Record<
  number,
  Record<string, ReturnType<typeof exported>>
> = {
  1: format1,
  2: {
    ...format1,
    bookFile: exported(bookFile, bookFileColumns),
    audioTrack: exported(audioTrack, [
      "id",
      "fileId",
      "position",
      "path",
      "size",
      "duration",
      "title",
    ]),
    audioChapter: exported(audioChapter, [
      "id",
      "fileId",
      "position",
      "title",
      "start",
    ]),
    book: exported(book, [...bookColumns, "duration"]),
    readingProgress: exported(readingProgress, [...progressColumns, "time"]),
  },
};

const hidden = <T extends SQLiteTable>(
  source: T,
  columns: ColumnName<T>[] | "all",
) => ({ source, columns: columns as string[] | "all" });

/**
 * Columns no format may send. Together with `formats` this covers every column
 * of the schema, which the tests check, so a new table or column cannot reach
 * phones, or miss them, without someone deciding.
 */
export const neverExported = [
  hidden(user, [
    "email",
    "emailVerified",
    "image",
    "role",
    "banned",
    "banReason",
    "banExpires",
    "createdAt",
    "updatedAt",
  ]),
  hidden(session, "all"),
  hidden(account, "all"),
  hidden(verification, "all"),
  // Bumped by every write to the row, even one that leaves the other columns
  // as they were, which would resend the whole table for nothing.
  hidden(book, ["updatedAt"]),
  hidden(reading, ["updatedAt"]),
  hidden(bookFile, ["sha256", "uploadSha256"]),
  // Private to its owner and rewritten on every page turn; phones fetch
  // their own through the reading routes.
  hidden(readingPosition, "all"),
  hidden(audioTrack, ["sha256"]),
  hidden(meta, "all"),
];

export const syncFormats = Object.keys(formats).map(Number);

const hashOf = (columns: string[], rows: SyncValue[][]) =>
  createHash("sha256")
    .update(JSON.stringify([columns, rows]))
    .digest("hex");

/**
 * Every table of the format with the hash of its content, and the columns and
 * rows of those whose hash differs from the one in `have`.
 */
export function pull(
  db: Db,
  format: number,
  have: Record<string, string> = {},
) {
  const tables = formats[format];
  if (!tables) {
    throw new ApiError(
      400,
      "sync_format_unsupported",
      `This server supports sync format ${syncFormats.join(", ")}`,
    );
  }
  // One read transaction, so all tables show the same moment and a loan never
  // arrives without its book.
  const snapshot = db.transaction((tx) =>
    Object.entries(tables).map(
      ([name, { source, columns, selection, where }]) => {
        const records = tx
          .select(selection)
          .from(source)
          .where(where)
          .orderBy(asc(source.id))
          .all();
        const rows = records.map((record) =>
          columns.map((column) => record[column] as SyncValue),
        );
        return { name, columns, rows };
      },
    ),
  );
  return {
    format,
    tables: Object.fromEntries(
      snapshot.map(({ name, columns, rows }) => {
        const hash = hashOf(columns, rows);
        return [name, have[name] === hash ? { hash } : { hash, columns, rows }];
      }),
    ),
  };
}
