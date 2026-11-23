import { eq, sql } from "drizzle-orm";
import {
  type BaseSQLiteDatabase,
  getTableConfig,
  index,
  integer,
  type SQLiteColumn,
  type SQLiteTable,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";

/** The phone's database: expo-sqlite on the phone, better-sqlite3 in tests. */
export type LocalDb = BaseSQLiteDatabase<"sync", unknown>;

type Api = ReturnType<typeof createApi>;
type Book = InferResponseType<Api["books"][":id"]["$get"], 200>;
type Loan = InferResponseType<
  Api["loans"]["lent"]["$get"],
  200
>["items"][number];
type Reading = InferResponseType<
  Api["reading"]["current"]["$get"],
  200
>["items"][number];

// One table per table of sync format 1, with exactly its columns. The types
// follow the server's columns, but the created tables accept null everywhere:
// a column missing from a pull is stored as null rather than refused.

export const member = sqliteTable("member", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

export const genre = sqliteTable("genre", {
  id: text("id").primaryKey(),
  key: text("key"),
  name: text("name"),
});

export const book = sqliteTable(
  "book",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    // Kept as the server keeps it, JSON text.
    authors: text("authors", { mode: "json" }).$type<string[]>().notNull(),
    sortKey: text("sort_key").notNull(),
    foldedTitle: text("folded_title").notNull(),
    foldedSortKey: text("folded_sort_key").notNull(),
    foldedSearchText: text("folded_search_text").notNull(),
    description: text("description"),
    pageCount: integer("page_count"),
    publishedYear: integer("published_year"),
    language: text("language"),
    coverPath: text("cover_path"),
    metadataSource: text("metadata_source"),
    genreId: text("genre_id"),
    createdAt: integer("created_at").notNull(),
    createdBy: text("created_by"),
  },
  (t) => [index("book_genre_id_idx").on(t.genreId)],
);

export const bookIdentifier = sqliteTable(
  "book_identifier",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id").notNull(),
    isbn13: text("isbn13").notNull(),
    label: text("label"),
  },
  (t) => [index("book_identifier_book_id_idx").on(t.bookId)],
);

export const location = sqliteTable("location", {
  id: text("id").primaryKey(),
  parentId: text("parent_id"),
  name: text("name").notNull(),
  position: integer("position").notNull(),
});

export const copy = sqliteTable(
  "copy",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id").notNull(),
    locationId: text("location_id"),
    format:
      text("format").$type<NonNullable<Book["copies"][number]["format"]>>(),
    note: text("note"),
    createdAt: integer("created_at").notNull(),
    createdBy: text("created_by"),
  },
  (t) => [
    index("copy_book_id_idx").on(t.bookId),
    index("copy_location_id_idx").on(t.locationId),
  ],
);

export const bookFile = sqliteTable(
  "book_file",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id").notNull(),
    format: text("format").$type<Book["files"][number]["format"]>().notNull(),
    path: text("path").notNull(),
    size: integer("size").notNull(),
    isProtected: integer("is_protected", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at").notNull(),
    createdBy: text("created_by"),
  },
  (t) => [index("book_file_book_id_idx").on(t.bookId)],
);

export const contact = sqliteTable("contact", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

export const loan = sqliteTable(
  "loan",
  {
    id: text("id").primaryKey(),
    direction: text("direction").$type<Loan["direction"]>().notNull(),
    bookId: text("book_id").notNull(),
    copyId: text("copy_id"),
    contactId: text("contact_id").notNull(),
    startedOn: text("started_on").notNull(),
    endedOn: text("ended_on"),
    note: text("note"),
  },
  (t) => [
    index("loan_book_id_idx").on(t.bookId),
    index("loan_copy_id_idx").on(t.copyId),
  ],
);

export const reading = sqliteTable(
  "reading",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    bookId: text("book_id").notNull(),
    status: text("status").$type<Reading["status"]>().notNull(),
    startedOn: text("started_on"),
    endedOn: text("ended_on"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    index("reading_user_book_idx").on(t.userId, t.bookId, t.createdAt),
    index("reading_book_id_idx").on(t.bookId),
  ],
);

export const readingProgress = sqliteTable(
  "reading_progress",
  {
    id: text("id").primaryKey(),
    readingId: text("reading_id").notNull(),
    date: text("date").notNull(),
    page: integer("page").notNull(),
  },
  (t) => [index("reading_progress_reading_id_idx").on(t.readingId, t.date)],
);

/** The local table for each table of sync format 1, by its name in a pull. */
export const syncedTables = {
  member,
  genre,
  book,
  bookIdentifier,
  location,
  copy,
  bookFile,
  contact,
  loan,
  reading,
  readingProgress,
};

/** The hash of each synced table as of the last pull that sent it. */
export const syncHash = sqliteTable("sync_hash", {
  tableName: text("table_name").primaryKey(),
  hash: text("hash").notNull(),
});

/** Facts about the copy, such as the sync format it was pulled in. */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/**
 * Everything that is dropped when the local schema changes. It is all a cache
 * of the server, refilled by the next pull; anything that must survive an app
 * update, such as unsent changes, does not belong here.
 */
const copyTables: SQLiteTable[] = [
  ...Object.values(syncedTables),
  syncHash,
  meta,
];

function definitionOf(table: SQLiteTable) {
  const { name, columns, indexes } = getTableConfig(table);
  const columnList = columns
    .map(
      (c) => `"${c.name}" ${c.getSQLType()}${c.primary ? " primary key" : ""}`,
    )
    .join(", ");
  return [
    `create table if not exists "${name}" (${columnList})`,
    ...indexes.map(({ config }) => {
      const indexed = (config.columns as SQLiteColumn[])
        .map((c) => `"${c.name}"`)
        .join(", ");
      return `create index if not exists "${config.name}" on "${name}" (${indexed})`;
    }),
  ];
}

const statements = copyTables.flatMap(definitionOf);

// The definition itself is the version, so any change to the tables empties
// the copy without anyone having to remember to bump a number.
const schemaVersion = statements.join(";\n");

/**
 * Creates the tables of the copy when missing, after dropping them all when
 * they were made by a different version of this file.
 */
export function prepareLocalDb(db: LocalDb) {
  db.transaction((tx) => {
    for (const statement of definitionOf(meta)) tx.run(sql.raw(statement));
    const stored = tx
      .select({ value: meta.value })
      .from(meta)
      .where(eq(meta.key, "schema"))
      .get();
    if (stored?.value === schemaVersion) return;
    for (const table of copyTables) {
      tx.run(sql.raw(`drop table if exists "${getTableConfig(table).name}"`));
    }
    for (const statement of statements) tx.run(sql.raw(statement));
    tx.insert(meta).values({ key: "schema", value: schemaVersion }).run();
  });
}
