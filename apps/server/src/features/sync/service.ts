import { createHash } from "node:crypto";
import { asc, getTableColumns, ne } from "drizzle-orm";
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import {
  account,
  apiKey,
  appPassword,
  audioChapter,
  audioTrack,
  book,
  bookFile,
  bookFileDigest,
  bookIdentifier,
  contact,
  copy,
  genre,
  kosyncPlace,
  loan,
  location,
  mark,
  meta,
  playerSettings,
  reading,
  readingGoal,
  readingPosition,
  readingProgress,
  series,
  session,
  transcript,
  transcriptLine,
  transcriptWord,
  user,
  verification,
  wishlistLink,
  wishMark,
} from "../../db/schema.ts";
import type { Tx } from "../reading/status.ts";
import { listWishes } from "../wishlist/wishes.ts";

type SyncValue = string | number | boolean | null | string[];

type ColumnName<T extends SQLiteTable> = keyof T["_"]["columns"] & string;
type Source = SQLiteTable & { id: AnySQLiteColumn };

const exported = <T extends Source>(source: T, columns: ColumnName<T>[]) => {
  const all = getTableColumns(source);
  const selection = Object.fromEntries(
    columns.map((name) => [name, all[name]]),
  ) as Record<string, AnySQLiteColumn>;
  return { source, columns: columns as string[], selection };
};

type Row = Record<string, unknown>;

type Exported = ReturnType<typeof exported> & {
  /** The rows as one person may see them; without it everybody gets the same. */
  seenBy?: (tx: Tx, userId: string, rows: Row[]) => Row[];
};

/**
 * What phones get, by format. Phones that have not updated keep asking for an
 * older format, so each one is a projection chosen column by column, never
 * the tables as they happen to be.
 */
type Projection = Record<string, Exported>;

/** The table as an older format has it, with the `added` columns at the end. */
const extended = <T extends Source>(
  older: { source: T; columns: string[] },
  added: ColumnName<T>[],
) => exported(older.source, [...(older.columns as ColumnName<T>[]), ...added]);

/** The 1.0 compatibility line; later formats start from it. */
const format3 = {
  member: exported(user, ["id", "name"]),
  genre: exported(genre, ["id", "key", "name"]),
  book: exported(book, [
    "id",
    "title",
    "subtitle",
    "authors",
    "sortAs",
    // The phone's SQLite cannot fold text either, so it searches and sorts
    // by the server's folded copies.
    "foldedTitle",
    "foldedSortKey",
    "foldedSearchText",
    "description",
    "pageCount",
    "duration",
    "publishedYear",
    "language",
    "coverPath",
    "sources",
    "genreId",
    "createdAt",
    "createdBy",
  ]),
  bookIdentifier: exported(bookIdentifier, ["id", "bookId", "isbn13"]),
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
  bookFile: exported(bookFile, [
    "id",
    "bookId",
    "format",
    "path",
    "size",
    "sha256",
    "isProtected",
    "createdAt",
    "createdBy",
  ]),
  audioTrack: exported(audioTrack, [
    "id",
    "fileId",
    "position",
    "path",
    "size",
    "duration",
    "sha256",
    "title",
  ]),
  audioChapter: exported(audioChapter, [
    "id",
    "fileId",
    "position",
    "title",
    "start",
  ]),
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
  readingProgress: exported(readingProgress, [
    "id",
    "readingId",
    "date",
    "page",
    "time",
  ]),
};

const format4 = {
  ...format3,
  reading: exported(reading, [
    "id",
    "userId",
    "bookId",
    "status",
    "startedOn",
    "endedOn",
    "rating",
    "note",
    "createdAt",
  ]),
};

const format5 = {
  ...format4,
  series: exported(series, ["id", "name", "foldedName", "createdAt"]),
  book: exported(book, [
    "id",
    "title",
    "subtitle",
    "authors",
    "sortAs",
    "foldedTitle",
    "foldedSortKey",
    "foldedSearchText",
    "description",
    "pageCount",
    "duration",
    "publishedYear",
    "language",
    "coverPath",
    "sources",
    "genreId",
    "seriesId",
    "seriesPosition",
    "createdAt",
    "createdBy",
  ]),
};

const format6 = {
  ...format5,
  readingGoal: exported(readingGoal, [
    "id",
    "userId",
    "year",
    "books",
    "pages",
  ]),
};

const format7 = {
  ...format6,
  loan: exported(loan, [
    "id",
    "direction",
    "bookId",
    "copyId",
    "contactId",
    "startedOn",
    "endedOn",
    "dueOn",
    "note",
  ]),
};

const format9 = {
  ...format7,
  book: exported(book, [
    "id",
    "title",
    "subtitle",
    "authors",
    "narrators",
    "sortAs",
    "foldedTitle",
    "foldedSortKey",
    "foldedSearchText",
    "description",
    "pageCount",
    "duration",
    "publishedYear",
    "language",
    "coverPath",
    "sources",
    "genreId",
    "seriesId",
    "seriesPosition",
    "createdAt",
    "createdBy",
  ]),
};

const format10 = {
  ...format9,
  reading: exported(reading, [
    "id",
    "userId",
    "bookId",
    "status",
    "format",
    "startedOn",
    "endedOn",
    "rating",
    "note",
    "createdAt",
  ]),
  readingProgress: exported(readingProgress, [
    "id",
    "readingId",
    "date",
    "page",
    "time",
    "automatic",
  ]),
};

/**
 * Where someone moved the books they want to read is private to them. The
 * others get only what the household's wishlists show: how the wishes follow
 * each other, as plain numbers, the first wish having the highest. Someone who
 * moved none of them needs no numbers, since `createdAt` orders them.
 */
const ownWantOrder: Exported["seenBy"] = (tx, userId, rows) => {
  const wishes = listWishes(tx, ne(reading.userId, userId));
  const moved = new Set(
    wishes.flatMap((wish) => (wish.wantOrder === null ? [] : wish.userId)),
  );
  const orders = new Map(
    wishes
      .filter((wish) => moved.has(wish.userId))
      .map((wish, i, { length }) => [wish.id, length - i]),
  );
  return rows.map((row) =>
    row.userId === userId
      ? row
      : { ...row, wantOrder: orders.get(row.id as string) ?? null },
  );
};

const format11 = {
  ...format10,
  book: extended(format10.book, ["coverTone"]),
  reading: {
    ...extended(format10.reading, ["wantOrder"]),
    seenBy: ownWantOrder,
  },
};

export const formats: Record<number, Projection> = {
  3: format3,
  // Adds the reading's rating and note.
  4: format4,
  // Adds series and each book's series link and position.
  5: format5,
  // Adds yearly reading goals.
  6: format6,
  // Adds the loan's due day.
  7: format7,
  // The same tables. It tells apps that `POST /books/remove` knows `only` and
  // `DELETE /files/{fileId}` knows `createdAt`: a server from before ignores
  // them and removes more than the person was asked about, so apps that rely
  // on them ask for 8 and send such a server nothing.
  8: format7,
  // Adds the book's narrators.
  9: format9,
  // Adds how a book was read and which progress entries the app logged.
  10: format10,
  // Adds the cover's tone and the order of the books someone wants to read.
  11: format11,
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
    "language",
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
  hidden(bookFile, ["uploadSha256"]),
  hidden(audioTrack, ["transcriptSha256"]),
  // Private to its owner and rewritten on every page turn; phones fetch
  // their own through the reading routes.
  hidden(readingPosition, "all"),
  // Private to their owner; phones exchange their own through the account routes.
  hidden(playerSettings, "all"),
  // Private to their owner; phones fetch their own through the marks routes.
  hidden(mark, "all"),
  hidden(meta, "all"),
  // A sync sends every phone the same rows, the wisher's included: what is
  // taken must never be among them.
  hidden(wishMark, "all"),
  hidden(wishlistLink, "all"),
  // What KOReader syncs with; phones have no use for it.
  hidden(bookFileDigest, "all"),
  hidden(kosyncPlace, "all"),
  // Secrets for OPDS Basic auth; phones use Better Auth sessions instead.
  hidden(appPassword, "all"),
  // Secrets for agents and scripts; phones use Better Auth sessions.
  hidden(apiKey, "all"),
  hidden(transcript, "all"),
  hidden(transcriptLine, "all"),
  hidden(transcriptWord, "all"),
];

export const syncFormats = Object.keys(formats).map(Number);

const hashOf = (columns: string[], rows: SyncValue[][]) =>
  createHash("sha256")
    .update(JSON.stringify([columns, rows]))
    .digest("hex");

type PulledTable = {
  hash: string;
  columns?: string[];
  rows?: SyncValue[][];
};

/**
 * A format's hash of every table, as the database stood at `revision`; one for
 * each person who asked for a table that not everybody sees alike.
 */
type CachedHashes = {
  revision: string;
  hashes: Record<string, string>;
};

// Only the hashes are kept: the rows of a library take megabytes per format,
// and most pulls come from a phone that is up to date and needs none of them.
const hashCache = new WeakMap<Db, Map<number, CachedHashes>>();

/**
 * Changes whenever any connection modifies the database: `PRAGMA data_version`
 * bumps on writes from other connections, `total_changes()` on writes from this
 * connection.
 */
function dbRevision(db: Db): string {
  const dataVersion = db.$client
    .prepare("pragma data_version")
    .pluck()
    .get() as number;
  const totalChanges = db.$client
    .prepare("select total_changes()")
    .pluck()
    .get() as number;
  return `${dataVersion}:${totalChanges}`;
}

/**
 * Every table of the format, as `userId` may see it, with the hash of its
 * content, and the columns and rows of those whose hash differs from the one
 * in `have`.
 */
export function pull(
  db: Db,
  userId: string,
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
  const byFormat = hashCache.get(db) ?? new Map<number, CachedHashes>();
  hashCache.set(db, byFormat);
  const cached = byFormat.get(format);
  const keyOf = (name: string) =>
    tables[name]?.seenBy ? `${name}:${userId}` : name;
  if (cached?.revision === dbRevision(db)) {
    const unchanged = Object.keys(tables).flatMap(
      (name): [string, PulledTable][] => {
        const hash = cached.hashes[keyOf(name)];
        return hash !== undefined && have[name] === hash
          ? [[name, { hash }]]
          : [];
      },
    );
    if (unchanged.length === Object.keys(tables).length) {
      return { format, tables: Object.fromEntries(unchanged) };
    }
  }
  // One read transaction, so all tables show the same moment and a loan never
  // arrives without its book.
  return db.transaction((tx) => {
    const revision = dbRevision(db);
    const known = cached?.revision === revision ? cached.hashes : {};
    const hashes = { ...known };
    const pulled = Object.entries(tables).map(
      ([name, { source, columns, selection, seenBy }]): [
        string,
        PulledTable,
      ] => {
        const knownHash = known[keyOf(name)];
        if (knownHash !== undefined && have[name] === knownHash) {
          return [name, { hash: knownHash }];
        }
        const all = tx
          .select(selection)
          .from(source)
          .orderBy(asc(source.id))
          .all();
        const records = seenBy ? seenBy(tx, userId, all) : all;
        const rows = records.map((record) =>
          columns.map((column) => record[column] as SyncValue),
        );
        // While the database is unchanged, so is the table: its known hash holds.
        const hash = knownHash ?? hashOf(columns, rows);
        hashes[keyOf(name)] = hash;
        return [name, have[name] === hash ? { hash } : { hash, columns, rows }];
      },
    );
    byFormat.set(format, { revision, hashes });
    return { format, tables: Object.fromEntries(pulled) };
  });
}
