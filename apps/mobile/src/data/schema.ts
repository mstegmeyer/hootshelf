import type { HighlightColour, ReadFormat } from "@hootshelf/core";
import { eq, ne, sql } from "drizzle-orm";
import {
  type BaseSQLiteDatabase,
  getTableConfig,
  index,
  integer,
  real,
  type SQLiteColumn,
  type SQLiteTable,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import type { InferResponseType } from "hono/client";
import type { createApi } from "./api.ts";
import type { CheckInput } from "./shelf-check-rules.ts";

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

// One table per table of the newest sync format, with exactly its columns. The types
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

export const series = sqliteTable("series", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  foldedName: text("folded_name").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const book = sqliteTable(
  "book",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    // Kept as the server keeps it, JSON text.
    authors: text("authors", { mode: "json" }).$type<string[]>().notNull(),
    narrators: text("narrators", { mode: "json" }).$type<string[]>().notNull(),
    sortAs: text("sort_as").notNull(),
    foldedTitle: text("folded_title").notNull(),
    foldedSortKey: text("folded_sort_key").notNull(),
    foldedSearchText: text("folded_search_text").notNull(),
    description: text("description"),
    pageCount: integer("page_count"),
    duration: integer("duration"),
    publishedYear: integer("published_year"),
    language: text("language"),
    coverPath: text("cover_path"),
    coverTone: text("cover_tone"),
    sources: text("sources", { mode: "json" }).$type<string[]>().notNull(),
    genreId: text("genre_id"),
    seriesId: text("series_id"),
    seriesPosition: real("series_position"),
    createdAt: integer("created_at").notNull(),
    createdBy: text("created_by"),
  },
  (t) => [
    index("book_genre_id_idx").on(t.genreId),
    index("book_series_id_idx").on(t.seriesId, t.seriesPosition),
  ],
);

export const bookIdentifier = sqliteTable(
  "book_identifier",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id").notNull(),
    isbn13: text("isbn13").notNull(),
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
    sha256: text("sha256").notNull(),
    isProtected: integer("is_protected", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at").notNull(),
    createdBy: text("created_by"),
  },
  (t) => [index("book_file_book_id_idx").on(t.bookId)],
);

export const audioTrack = sqliteTable(
  "audio_track",
  {
    id: text("id").primaryKey(),
    fileId: text("file_id").notNull(),
    position: integer("position").notNull(),
    path: text("path").notNull(),
    size: integer("size").notNull(),
    duration: integer("duration").notNull(),
    sha256: text("sha256").notNull(),
    title: text("title").notNull(),
  },
  (t) => [index("audio_track_file_id_idx").on(t.fileId, t.position)],
);

export const audioChapter = sqliteTable(
  "audio_chapter",
  {
    id: text("id").primaryKey(),
    fileId: text("file_id").notNull(),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    start: integer("start").notNull(),
  },
  (t) => [index("audio_chapter_file_id_idx").on(t.fileId, t.position)],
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
    dueOn: text("due_on"),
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
    format: text("format").$type<ReadFormat>(),
    startedOn: text("started_on"),
    endedOn: text("ended_on"),
    rating: integer("rating"),
    note: text("note"),
    /**
     * Where a wanted book stands, or null while it was never moved. Other
     * people's are only numbers that put their wishes in order.
     */
    wantOrder: real("want_order"),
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
    page: integer("page"),
    time: integer("time"),
    automatic: integer("automatic", { mode: "boolean" }),
  },
  (t) => [index("reading_progress_reading_id_idx").on(t.readingId, t.date)],
);

export const readingGoal = sqliteTable(
  "reading_goal",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    year: integer("year").notNull(),
    books: integer("books"),
    pages: integer("pages"),
  },
  (t) => [index("reading_goal_user_year_idx").on(t.userId, t.year)],
);

/** The local table for each table of a sync format, by its name in a pull. */
export const syncedTables = {
  member,
  genre,
  series,
  book,
  bookIdentifier,
  location,
  copy,
  bookFile,
  audioTrack,
  audioChapter,
  contact,
  loan,
  reading,
  readingProgress,
  readingGoal,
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

/** Under this key `meta` keeps the hash of the bookmarks last fetched. */
export const marksHashKey = "marks";
export const sharedHashKey = "sharedHighlights";

/** The kinds of change the phone can make while offline. */
export type ChangeKind =
  | "status"
  | "progress"
  | "finish"
  | "reopen"
  | "review"
  | "lend"
  | "return"
  | "pageCount"
  | "remove"
  | "goal"
  | "editLoan"
  | "removeProgress"
  | "markPut"
  | "markDelete"
  | "moveCopy"
  | "wantPlace";

/**
 * Changes made on the phone that the server has not accepted yet, sent in
 * `seq` order. Each is kept as what the person meant, not as an HTTP request:
 * `intent` and `refs` are typed per kind in queue.ts, and sync.ts turns the
 * intent into the API call when it sends it, so a change made before an app
 * update is sent the way the updated app sends it.
 */
export const queuedChange = sqliteTable("queued_change", {
  seq: integer("seq").primaryKey(),
  kind: text("kind").$type<ChangeKind>().notNull(),
  intent: text("intent", { mode: "json" }).$type<unknown>().notNull(),
  userId: text("user_id").notNull(),
  /** The synced tables the change writes to, by their name in a pull. */
  tables: text("tables", { mode: "json" })
    .$type<(keyof typeof syncedTables)[]>()
    .notNull(),
  /** What the change is about, kept for describing it after a refusal. */
  refs: text("refs", { mode: "json" }).$type<unknown>().notNull(),
  state: text("state").$type<"waiting" | "refused">().notNull(),
  /** Why the server refused it, or why its last attempt failed while it waits. */
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  queuedAt: integer("queued_at").notNull(),
  /** How often a run took it for sending, whatever came of it. */
  attempts: integer("attempts").notNull(),
  lastAttemptAt: integer("last_attempt_at"),
  /** How often in a row the server answered with an error that may pass. */
  failures: integer("failures").notNull(),
  /** A run is sending it now, so it must not be rewritten. */
  sending: integer("sending", { mode: "boolean" }).notNull(),
  /**
   * The waiting change this one builds on, such as the status that starts the
   * read-through it logs progress in; if that one is not accepted, neither is
   * this one.
   */
  dependsOn: integer("depends_on"),
});

/**
 * Where a book scanned offline goes once it is added, chosen when it was
 * scanned: a copy in the library, borrowed from a known or new person since
 * `borrowedOn`, or the scanner's reading list.
 */
export type ToAddDestination = {
  /**
   * How often the household had the book when "One more copy" was said: only
   * more than that says that this one is there.
   */
  had?: number;
  /**
   * The scanner's pile read or sent it, and may take it off by itself once the
   * household has it. Anything else was kept on purpose and stays.
   */
  pile?: true;
} & (
  | {
      kind: "library";
      locationId: string | null;
      format: (typeof copy.$inferSelect)["format"];
    }
  | {
      kind: "borrowed";
      contact: { id: string } | { name: string };
      borrowedOn: string;
      /** Missing in scans from before due days. */
      dueOn?: string | null;
    }
  | { kind: "reading-list" }
);

/** Books scanned and not yet added: the scanner's pile. */
export const toAdd = sqliteTable("to_add", {
  seq: integer("seq").primaryKey(),
  isbn13: text("isbn13").notNull(),
  destination: text("destination", { mode: "json" })
    .$type<ToAddDestination>()
    .notNull(),
  scannedAt: integer("scanned_at").notNull(),
});

/**
 * Where the signed-in person is in each e-book file: the newer of what this
 * phone saved and what it last fetched. Never part of a pull.
 */
export const readingPosition = sqliteTable("reading_position", {
  fileId: text("file_id").primaryKey(),
  locator: text("locator").notNull(),
  fraction: real("fraction").notNull(),
  reachedAt: integer("reached_at").notNull(),
  /** The server has this one: it was sent and accepted, or fetched from it. */
  sent: integer("sent", { mode: "boolean" }).notNull(),
});

/** E-book files kept on this device, in the documents folder. */
export const download = sqliteTable("download", {
  fileId: text("file_id").primaryKey(),
  bookId: text("book_id").notNull(),
  format: text("format")
    .$type<(typeof bookFile.$inferSelect)["format"]>()
    .notNull(),
  /**
   * "hand": fetched by the person, also by listening, and kept until they
   * remove it. "auto": fetched because the book is being read. "declined":
   * removed by the person while the book is being read, so that the automatic
   * pass leaves the book alone until then; there is no file.
   */
  how: text("how").$type<"hand" | "auto" | "declined">().notNull(),
  /** Bytes on the device. */
  size: integer("size").notNull(),
  /** Content SHA-256 of the downloaded file (or audiobook tracks hash); another hash on the server means a replaced file. */
  sha256: text("sha256"),
  downloadedAt: integer("downloaded_at").notNull(),
});

/**
 * The signed-in person's bookmarks, as `GET /marks` last sent them, with the
 * changes still waiting on top. Never part of a pull.
 */
export const mark = sqliteTable("mark", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  fileId: text("file_id"),
  format: text("format")
    .$type<(typeof bookFile.$inferSelect)["format"]>()
    .notNull(),
  locator: text("locator").notNull(),
  time: integer("time"),
  duration: integer("duration"),
  note: text("note"),
  found: integer("found", { mode: "boolean" }).notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  kind: text("kind").$type<"bookmark" | "highlight">().notNull(),
  colour: text("colour").$type<HighlightColour>(),
  shared: integer("shared", { mode: "boolean" }).notNull(),
});

/** What others share, as `GET /marks/shared` last sent it, in its order. */
export const sharedHighlight = sqliteTable("shared_highlight", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  userName: text("user_name").notNull(),
  bookId: text("book_id").notNull(),
  colour: text("colour").$type<HighlightColour>().notNull(),
  passage: text("passage").notNull(),
  chapter: text("chapter"),
  note: text("note"),
});

/** The open checks of what stands in a place, one per place. */
export const shelfCheck = sqliteTable("shelf_check", {
  locationId: text("location_id").primaryKey(),
  /** Whether the places inside are checked too. */
  inside: integer("inside", { mode: "boolean" }).notNull(),
  // What the person did, as `CheckInput` in shelf-check-rules.ts has it.
  scans: text("scans", { mode: "json" }).$type<CheckInput["scans"]>().notNull(),
  ticked: text("ticked", { mode: "json" })
    .$type<CheckInput["ticked"]>()
    .notNull(),
  same: text("same", { mode: "json" }).$type<CheckInput["same"]>().notNull(),
  moved: text("moved", { mode: "json" }).$type<CheckInput["moved"]>().notNull(),
  startedAt: integer("started_at").notNull(),
});

/** Choices made on this device, by key. */
export const setting = sqliteTable("setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/**
 * The copy of the server: refilled by the next pull, so an app update may
 * change these tables. Anything that must survive an app update, such as
 * unsent changes, does not belong here.
 */
const copyTables: SQLiteTable[] = [...Object.values(syncedTables), syncHash];

/**
 * What only the phone knows, so it is never dropped: made and changed only by
 * `keptMigrations`. `meta` is among them so that what the runs found out and
 * the reading positions' revision outlive a rebuilt copy.
 */
export const keptTables: SQLiteTable[] = [
  queuedChange,
  toAdd,
  readingPosition,
  download,
  mark,
  sharedHighlight,
  shelfCheck,
  setting,
  meta,
];

type QueuedChangeV1 = {
  seq: number;
  kind: ChangeKind;
  body: string;
  refs: string;
} & Record<string, unknown>;

/**
 * The steps that build the kept tables, in order; `PRAGMA user_version` counts
 * those a database has run. A step, once shipped, never changes: a change to
 * the kept tables is a new step at the end. Each writes its SQL out instead of
 * deriving it from the tables above, which describe only the latest version.
 */
export const keptMigrations: ((tx: LocalDb) => void)[] = [
  // 1: the tables of the 1.0 app, which created them when missing.
  (tx) => {
    for (const statement of [
      `create table if not exists "queued_change" ("seq" integer primary key, "kind" text, "method" text, "path" text, "body" text, "user_id" text, "tables" text, "refs" text, "state" text, "error_code" text, "error_message" text, "queued_at" integer, "attempts" integer, "last_attempt_at" integer)`,
      `create table if not exists "to_add" ("seq" integer primary key, "isbn13" text, "destination" text, "scanned_at" integer)`,
      `create table if not exists "reading_position" ("file_id" text primary key, "locator" text, "fraction" real, "reached_at" integer, "sent" integer)`,
      `create table if not exists "download" ("file_id" text primary key, "book_id" text, "format" text, "how" text, "size" integer, "downloaded_at" integer)`,
      `create table if not exists "setting" ("key" text primary key, "value" text)`,
      `create table if not exists "meta" ("key" text primary key, "value" text)`,
    ]) {
      tx.run(sql.raw(statement));
    }
  },
  // 2: changes kept as intents instead of requests, with what a run needs to
  // retry, hold back and cascade them. The book and the loan move from the
  // path into the intent.
  (tx) => {
    tx.run(
      sql.raw(
        `create table "queued_change_2" ("seq" integer primary key, "kind" text, "intent" text, "user_id" text, "tables" text, "refs" text, "state" text, "error_code" text, "error_message" text, "queued_at" integer, "attempts" integer, "last_attempt_at" integer, "failures" integer, "sending" integer, "depends_on" integer)`,
      ),
    );
    const rows = tx.all<QueuedChangeV1>(
      sql.raw(`select * from "queued_change" order by "seq"`),
    );
    for (const row of rows) {
      const body = JSON.parse(row.body) as Record<string, unknown>;
      const refs = JSON.parse(row.refs) as { bookId: string; loanId?: string };
      const intent =
        row.kind === "lend"
          ? body
          : row.kind === "return"
            ? { loanId: refs.loanId, ...body }
            : { bookId: refs.bookId, ...body };
      tx.run(
        sql`insert into "queued_change_2" ("seq", "kind", "intent", "user_id", "tables", "refs", "state", "error_code", "error_message", "queued_at", "attempts", "last_attempt_at", "failures", "sending", "depends_on") values (${row.seq}, ${row.kind}, ${JSON.stringify(intent)}, ${row.user_id}, ${row.tables}, ${row.refs}, ${row.state}, ${row.error_code}, ${row.error_message}, ${row.queued_at}, ${row.attempts}, ${row.last_attempt_at}, 0, 0, null)`,
      );
    }
    tx.run(sql.raw(`drop table "queued_change"`));
    tx.run(sql.raw(`alter table "queued_change_2" rename to "queued_change"`));
  },
  // 3: content hash on each downloaded file, so a same-size replacement is detected.
  (tx) => {
    tx.run(sql.raw(`alter table "download" add column "sha256" text`));
  },
  // 4: bookmarks, which no pull brings.
  (tx) => {
    tx.run(
      sql.raw(
        `create table "mark" ("id" text primary key, "book_id" text, "file_id" text, "format" text, "locator" text, "time" integer, "duration" integer, "note" text, "found" integer, "created_at" integer, "updated_at" integer)`,
      ),
    );
  },
  // 5: highlights, and those others share.
  (tx) => {
    for (const statement of [
      `alter table "mark" add column "kind" text default 'bookmark'`,
      `alter table "mark" add column "colour" text`,
      `alter table "mark" add column "shared" integer default 0`,
      `create table "shared_highlight" ("id" text primary key, "user_id" text, "user_name" text, "book_id" text, "colour" text, "passage" text, "chapter" text, "note" text)`,
    ]) {
      tx.run(sql.raw(statement));
    }
  },
  // 6: the open checks of places.
  (tx) => {
    tx.run(
      sql.raw(
        `create table "shelf_check" ("location_id" text primary key, "inside" integer, "scans" text, "ticked" text, "same" text, "moved" text, "started_at" integer)`,
      ),
    );
  },
];

type ColumnShape = { name: string; type: string; primary: boolean };

function definitionOf(table: SQLiteTable) {
  const { name, columns, indexes } = getTableConfig(table);
  const shape: ColumnShape[] = columns.map((c) => ({
    name: c.name,
    type: c.getSQLType(),
    primary: c.primary,
  }));
  const columnList = shape
    .map((c) => `"${c.name}" ${c.type}${c.primary ? " primary key" : ""}`)
    .join(", ");
  return {
    name,
    columns: shape,
    create: `create table "${name}" (${columnList})`,
    indexes: indexes.map(({ config }) => ({
      name: config.name,
      columns: (config.columns as SQLiteColumn[]).map((c) => c.name),
    })),
  };
}

const definitions = copyTables.map(definitionOf);

// The definition itself is the version, so any change to the tables is
// noticed without anyone having to remember to bump a number.
const schemaVersion = JSON.stringify(definitions);

/**
 * Brings one table of the copy to its definition. A missing table is created
 * and a missing column added; a table that differs in any other way (a
 * column's type or primary key changed, a column gone) is dropped and created
 * again, empty. Indexes are made to match. Returns whether rows were lost.
 */
function alignTable(
  tx: LocalDb,
  { name, columns, create, indexes }: ReturnType<typeof definitionOf>,
) {
  const built = tx
    .all<{ name: string; type: string; pk: number }>(
      sql.raw(`pragma table_info("${name}")`),
    )
    .map((c) => ({
      name: c.name,
      type: c.type.toLowerCase(),
      primary: c.pk > 0,
    }));
  const wanted = new Map(columns.map((c) => [c.name, c]));
  const fits = built.every((c) => {
    const want = wanted.get(c.name);
    return want?.type === c.type && want.primary === c.primary;
  });
  const missing = columns.filter((c) => !built.some((b) => b.name === c.name));
  const rebuilt = built.length > 0 && !fits;
  if (rebuilt) tx.run(sql.raw(`drop table "${name}"`));
  if (built.length === 0 || rebuilt) {
    tx.run(sql.raw(create));
  } else {
    for (const c of missing) {
      // The copy's columns carry no constraints besides the primary key, so
      // any of them can be added to a table that holds rows.
      tx.run(sql.raw(`alter table "${name}" add column "${c.name}" ${c.type}`));
    }
  }

  const existing = tx
    .all<{ name: string; origin: string }>(
      sql.raw(`pragma index_list("${name}")`),
    )
    .filter((i) => i.origin === "c");
  for (const { name: indexName } of existing) {
    const want = indexes.find((i) => i.name === indexName);
    const on = tx
      .all<{ name: string }>(sql.raw(`pragma index_info("${indexName}")`))
      .map((c) => c.name);
    if (want?.columns.join() !== on.join()) {
      tx.run(sql.raw(`drop index "${indexName}"`));
    }
  }
  for (const index of indexes) {
    const indexed = index.columns.map((c) => `"${c}"`).join(", ");
    tx.run(
      sql.raw(
        `create index if not exists "${index.name}" on "${name}" (${indexed})`,
      ),
    );
  }
  return rebuilt;
}

/** Whether the database has no table yet; ask before `prepareLocalDb`. */
export const isNewDatabase = (db: LocalDb) =>
  db.all(sql`select 1 from sqlite_master where type = 'table' limit 1`)
    .length === 0;

/**
 * How many of `keptMigrations` the database has run. Read with `all`, never
 * `get`: for raw SQL the phone's driver steps `get` once and leaves the
 * statement open, and SQLite then refuses every `drop table` that follows in
 * `prepareLocalDb`. A query builder's `get` runs to its end and is safe.
 */
export const keptVersion = (db: LocalDb) =>
  db.all<{ user_version: number }>(sql.raw("pragma user_version"))[0]
    ?.user_version ?? 0;

/**
 * Runs the steps of `keptMigrations` the database has not run yet, then
 * brings the tables of the copy to what this file describes when they were
 * made by a different version of it. All or nothing.
 *
 * The copy is changed in place, so that the library stays readable until the
 * next pull, which may be far off: away from home, or with a server that does
 * not speak this app's sync format yet. New tables and columns are created
 * empty; only a table that changed in another way loses its rows. The hashes
 * of the last pull are then forgotten, so the next pull sends every table
 * again and fills what is new. Read queries must therefore cope with a column
 * added by an update being null, and a table added by one being empty, until
 * that pull.
 */
export function prepareLocalDb(db: LocalDb) {
  db.transaction((tx) => {
    const ran = keptVersion(tx);
    for (const [i, migrate] of keptMigrations.entries()) {
      if (i >= ran) migrate(tx);
    }
    if (ran < keptMigrations.length) {
      tx.run(sql.raw(`pragma user_version = ${keptMigrations.length}`));
    }
    const stored = tx
      .select({ value: meta.value })
      .from(meta)
      .where(eq(meta.key, "schema"))
      .get();
    if (stored?.value === schemaVersion) return;
    let lost = false;
    for (const definition of definitions) {
      if (alignTable(tx, definition)) lost = true;
    }
    tx.delete(syncHash).run();
    // A table that lost its rows leaves the library incomplete: it counts as
    // not loaded until a pull fills it again.
    if (lost) tx.delete(meta).where(eq(meta.key, "format")).run();
    tx.insert(meta)
      .values({ key: "schema", value: schemaVersion })
      .onConflictDoUpdate({ target: meta.key, set: { value: schemaVersion } })
      .run();
  });
}

/** Empties the copy and the kept tables, as signing out does; their schema stays. */
export function emptyLocalDb(db: LocalDb) {
  db.transaction((tx) => {
    for (const table of [...copyTables, ...keptTables]) {
      tx.delete(table)
        .where(table === meta ? ne(meta.key, "schema") : undefined)
        .run();
    }
  });
  // Rewrites the file without the rows ever deleted, then empties the log that
  // still holds them. Signing out goes on when one of the two fails.
  try {
    db.run(sql`vacuum`);
  } catch {}
  try {
    db.all(sql`pragma wal_checkpoint(truncate)`);
  } catch {}
}
