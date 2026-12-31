import {
  highlightColours,
  readFormats,
  type StampedSettings,
} from "@hootshelf/core";
import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Better Auth tables (core plus the admin plugin's fields). Better Auth works
// with Date objects, so these use timestamp_ms; the stored value is still
// integer milliseconds like everywhere else.

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  /** Of the web app; null follows the browser. */
  language: text("language"),
  role: text("role"),
  banned: integer("banned", { mode: "boolean" }).default(false),
  banReason: text("ban_reason"),
  banExpires: integer("ban_expires", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    impersonatedBy: text("impersonated_by"),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp_ms",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp_ms",
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// Domain tables: text UUID ids, integer millisecond timestamps, calendar dates
// as YYYY-MM-DD text.

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const timestamp = (name: string) =>
  integer(name)
    .notNull()
    .$defaultFn(() => Date.now());

export const bookFormats = ["paperback", "hardcover", "other"] as const;
export const loanDirections = ["lent", "borrowed"] as const;
export const readingStatuses = [
  "want",
  "reading",
  "read",
  "abandoned",
] as const;

/**
 * A built-in genre has a `key` and is shown in each person's language until
 * someone renames it; a genre people add has only a `name`.
 */
export const genre = sqliteTable(
  "genre",
  {
    id: id(),
    key: text("key").unique(),
    name: text("name"),
  },
  (t) => [
    check(
      "genre_key_or_name_check",
      sql`${t.key} is not null or ${t.name} is not null`,
    ),
  ],
);

export const series = sqliteTable(
  "series",
  {
    id: id(),
    name: text("name").notNull(),
    foldedName: text("folded_name").notNull(),
    createdAt: timestamp("created_at"),
  },
  (t) => [uniqueIndex("series_folded_name_idx").on(t.foldedName)],
);

export const book = sqliteTable(
  "book",
  {
    id: id(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    authors: text("authors", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    narrators: text("narrators", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    // "Eco, Umberto": the first author as the Library sorts by author.
    sortAs: text("sort_key").notNull().default(""),
    // Written only through `withFolded` in features/books/fold.ts.
    foldedTitle: text("folded_title").notNull().default(""),
    foldedSortKey: text("folded_sort_key").notNull().default(""),
    foldedSearchText: text("folded_search_text").notNull().default(""),
    description: text("description"),
    pageCount: integer("page_count"),
    duration: integer("duration"),
    publishedYear: integer("published_year"),
    language: text("language"),
    coverPath: text("cover_path"),
    // As `#rrggbb`; null for a cover in black, white and grey too.
    coverTone: text("cover_tone"),
    sources: text("metadata_source", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    genreId: text("genre_id").references(() => genre.id, {
      onDelete: "restrict",
    }),
    seriesId: text("series_id").references(() => series.id, {
      onDelete: "restrict",
    }),
    seriesPosition: real("series_position"),
    createdAt: timestamp("created_at"),
    // Removing a user keeps the books and copies they added.
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at").$onUpdateFn(() => Date.now()),
  },
  (t) => [
    // The Library's sorts by title and by author, with their keyset pages.
    index("book_folded_title_idx").on(t.foldedTitle),
    index("book_folded_sort_key_idx").on(t.foldedSortKey, t.foldedTitle),
    index("book_created_at_idx").on(t.createdAt),
    index("book_genre_id_idx").on(t.genreId),
    index("book_series_id_idx").on(t.seriesId, t.seriesPosition),
    check(
      "book_page_count_check",
      sql`${t.pageCount} is null or ${t.pageCount} > 0`,
    ),
    check(
      "book_duration_check",
      sql`${t.duration} is null or ${t.duration} > 0`,
    ),
    check(
      "book_series_position_check",
      sql`${t.seriesPosition} is null or ${t.seriesPosition} >= 0`,
    ),
  ],
);

export const bookIdentifier = sqliteTable(
  "book_identifier",
  {
    id: id(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id, { onDelete: "cascade" }),
    isbn13: text("isbn13").notNull().unique(),
  },
  (t) => [index("book_identifier_book_id_idx").on(t.bookId)],
);

export const location = sqliteTable(
  "location",
  {
    id: id(),
    parentId: text("parent_id").references((): AnySQLiteColumn => location.id, {
      onDelete: "restrict",
    }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("location_parent_id_idx").on(t.parentId, t.position)],
);

export const copy = sqliteTable(
  "copy",
  {
    id: id(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id, { onDelete: "restrict" }),
    locationId: text("location_id").references(() => location.id, {
      onDelete: "restrict",
    }),
    format: text("format", { enum: bookFormats }),
    note: text("note"),
    createdAt: timestamp("created_at"),
    // Removing a user keeps the books and copies they added.
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("copy_book_id_idx").on(t.bookId),
    index("copy_location_id_idx").on(t.locationId),
    check(
      "copy_format_check",
      sql`${t.format} in ('paperback', 'hardcover', 'other')`,
    ),
  ],
);

export const ebookFormats = ["epub", "pdf"] as const;
export const fileFormats = [...ebookFormats, "audio"] as const;

/**
 * An e-book file in the e-book folder, or an audiobook in the audiobook folder:
 * a single file, or a folder of its own with its tracks.
 */
export const bookFile = sqliteTable(
  "book_file",
  {
    id: id(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id, { onDelete: "restrict" }),
    format: text("format", { enum: fileFormats }).notNull(),
    // Relative to the e-book folder (the audiobook folder for an audiobook,
    // where it names its folder or its only file), with "/" separators.
    path: text("path").notNull().unique(),
    size: integer("size").notNull(),
    // Of the file as it is on disk, which differs from the upload once
    // metadata has been written into it. Both identify a duplicate upload.
    sha256: text("sha256").notNull(),
    uploadSha256: text("upload_sha256").notNull(),
    isProtected: integer("is_protected", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: timestamp("created_at"),
    // Removing a user keeps the files they added.
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    uniqueIndex("book_file_book_format_idx").on(t.bookId, t.format),
    index("book_file_sha256_idx").on(t.sha256),
    index("book_file_upload_sha256_idx").on(t.uploadSha256),
    check(
      "book_file_format_check",
      sql`${t.format} in ('epub', 'pdf', 'audio')`,
    ),
  ],
);

export const audioTrack = sqliteTable(
  "audio_track",
  {
    id: id(),
    fileId: text("file_id")
      .notNull()
      .references(() => bookFile.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    // Relative to the audiobook folder, with "/" separators.
    path: text("path").notNull(),
    size: integer("size").notNull(),
    // Milliseconds.
    duration: integer("duration").notNull(),
    sha256: text("sha256").notNull(),
    title: text("title").notNull(),
    // Of the VTT file that Hootshelf wrote beside the track, so that it never
    // takes one of somebody else for its own.
    transcriptSha256: text("transcript_sha256"),
  },
  (t) => [
    uniqueIndex("audio_track_file_position_idx").on(t.fileId, t.position),
    index("audio_track_sha256_idx").on(t.sha256),
  ],
);

export const audioChapter = sqliteTable(
  "audio_chapter",
  {
    id: id(),
    fileId: text("file_id")
      .notNull()
      .references(() => bookFile.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    // Milliseconds on the whole audiobook's line.
    start: integer("start").notNull(),
  },
  (t) => [
    uniqueIndex("audio_chapter_file_position_idx").on(t.fileId, t.position),
  ],
);

/** What is spoken in an audiobook. The lines and their index go with it only
 * through `features/transcripts/store.ts`, so no cascade may delete it. */
export const transcript = sqliteTable("transcript", {
  // A number, because the ids of its lines are built from it.
  id: integer("id").primaryKey(),
  fileId: text("file_id")
    .notNull()
    .unique()
    .references(() => bookFile.id, { onDelete: "restrict" }),
  createdAt: integer("created_at").notNull(),
  // How far a transcript made in the browser reaches, in ms; null when it is complete.
  until: integer("until"),
  // The speech model's name when it was made in the browser, not uploaded. Any
  // text, so that a new model needs no change here.
  model: text("model"),
});

/** `id` is `transcript.id * lineRoom + position`: the full-text index can only
 * point to numbers, the next line is `id + 1`, and one transcript is one range.
 * That range is the link to `transcript`, so there is no foreign key. */
export const transcriptLine = sqliteTable("transcript_line", {
  id: integer("id").primaryKey(),
  // Milliseconds on the whole book's timeline.
  start: integer("start").notNull(),
  end: integer("end").notNull(),
  text: text("text").notNull(),
});

/** Every word of the index once, to look for similar ones. Words of removed
 * transcripts stay until the index is rebuilt; they find nothing. */
export const transcriptWord = sqliteTable("transcript_word", {
  word: text("word").primaryKey(),
});

export const contact = sqliteTable(
  "contact",
  {
    id: id(),
    name: text("name").notNull(),
  },
  (t) => [index("contact_name_idx").on(t.name)],
);

export const loan = sqliteTable(
  "loan",
  {
    id: id(),
    direction: text("direction", { enum: loanDirections }).notNull(),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id, { onDelete: "restrict" }),
    // A lent loan stays as history after its copy is removed.
    copyId: text("copy_id").references(() => copy.id, {
      onDelete: "set null",
    }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "restrict" }),
    startedOn: text("started_on").notNull(),
    endedOn: text("ended_on"),
    /** The day the book should be back by, if one was agreed. */
    dueOn: text("due_on"),
    note: text("note"),
  },
  (t) => [
    index("loan_book_id_idx").on(t.bookId),
    index("loan_copy_id_idx").on(t.copyId),
    index("loan_contact_id_idx").on(t.contactId),
    index("loan_ended_on_idx").on(t.endedOn),
    // A copy is lent to one person at a time.
    uniqueIndex("loan_active_copy_idx")
      .on(t.copyId)
      .where(sql`${t.copyId} is not null and ${t.endedOn} is null`),
    check(
      "loan_direction_check",
      sql`${t.direction} = 'lent' or ${t.copyId} is null`,
    ),
    check(
      "loan_direction_value_check",
      sql`${t.direction} in ('lent', 'borrowed')`,
    ),
    check(
      "loan_dates_check",
      sql`${t.endedOn} is null or ${t.endedOn} >= ${t.startedOn}`,
    ),
    check(
      "loan_due_check",
      sql`${t.dueOn} is null or ${t.dueOn} >= ${t.startedOn}`,
    ),
  ],
);

export const reading = sqliteTable(
  "reading",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id, { onDelete: "restrict" }),
    status: text("status", { enum: readingStatuses }).notNull(),
    format: text("format", { enum: readFormats }),
    startedOn: text("started_on"),
    endedOn: text("ended_on"),
    // The reader's verdict on a finished or abandoned read-through, visible to
    // the household. The note's length is enforced in the API.
    rating: integer("rating"),
    note: text("note"),
    // The moment a wanted book stands at since its reader moved it on their
    // list; null while it stands where it was wanted. Real, so that there is
    // room between two moments.
    wantOrder: real("want_order"),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at").$onUpdateFn(() => Date.now()),
  },
  (t) => [
    index("reading_user_book_idx").on(t.userId, t.bookId, t.createdAt),
    index("reading_book_id_idx").on(t.bookId),
    check(
      "reading_status_check",
      sql`${t.status} in ('want', 'reading', 'read', 'abandoned')`,
    ),
    check(
      "reading_format_check",
      sql`${t.format} is null or ${t.format} in ('print', 'ebook', 'audiobook')`,
    ),
    check(
      "reading_rating_check",
      sql`${t.rating} is null or ${t.rating} between 1 and 5`,
    ),
  ],
);

export const readingProgress = sqliteTable(
  "reading_progress",
  {
    id: id(),
    readingId: text("reading_id")
      .notNull()
      .references(() => reading.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    page: integer("page"),
    time: integer("time"),
    automatic: integer("automatic", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (t) => [
    index("reading_progress_reading_id_idx").on(t.readingId, t.date),
    check(
      "reading_progress_unit_check",
      sql`(${t.page} is null) <> (${t.time} is null)`,
    ),
    check(
      "reading_progress_range_check",
      sql`(${t.page} is null or ${t.page} >= 0) and (${t.time} is null or ${t.time} >= 0)`,
    ),
  ],
);

/** Where a person is in an e-book file. Theirs alone: phones never get it through sync. */
export const readingPosition = sqliteTable(
  "reading_position",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    fileId: text("file_id")
      .notNull()
      .references(() => bookFile.id, { onDelete: "cascade" }),
    // The reader's own description of the place; the server never looks inside.
    locator: text("locator").notNull(),
    fraction: real("fraction").notNull(),
    // On the device that reached it, never later than the server's now.
    reachedAt: integer("reached_at").notNull(),
    // Taken from a counter that only goes up (`meta`), at every change of the
    // row, so that a device can ask for what changed since it last asked.
    revision: integer("revision").notNull().default(0),
  },
  (t) => [
    uniqueIndex("reading_position_user_file_idx").on(t.userId, t.fileId),
    index("reading_position_user_revision_idx").on(t.userId, t.revision),
    check(
      "reading_position_fraction_check",
      sql`${t.fraction} between 0 and 1`,
    ),
  ],
);

export const markKinds = ["bookmark", "highlight"] as const;

/**
 * A bookmark or highlight in a book. Its owner's, but for a highlight they
 * share with the household; phones get them through the marks routes, never
 * through sync.
 */
export const mark = sqliteTable(
  "mark",
  {
    // Made by the client, so that sending it again adds nothing.
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    bookId: text("book_id")
      .notNull()
      .references(() => book.id, { onDelete: "restrict" }),
    fileId: text("file_id").references(() => bookFile.id, {
      onDelete: "set null",
    }),
    format: text("format", { enum: fileFormats }).notNull(),
    kind: text("kind", { enum: markKinds }).notNull().default("bookmark"),
    // A highlight's, which no bookmark has.
    colour: text("colour", { enum: highlightColours }),
    // Since when the household sees a highlight; null while its owner alone does.
    sharedAt: integer("shared_at"),
    // An EPUB's Readium locator, a PDF's page index, or an audiobook's chapter
    // and time in it (`@hootshelf/core`).
    locator: text("locator").notNull(),
    // Where in the audiobook, and how long it was then, in milliseconds.
    time: integer("time"),
    duration: integer("duration"),
    note: text("note"),
    // False once the book's file was replaced by one without this place.
    found: integer("found", { mode: "boolean" }).notNull().default(true),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at").$onUpdateFn(() => Date.now()),
  },
  (t) => [
    index("mark_user_book_idx").on(t.userId, t.bookId),
    index("mark_book_format_idx").on(t.bookId, t.format),
    index("mark_file_id_idx").on(t.fileId),
    check("mark_format_check", sql`${t.format} in ('epub', 'pdf', 'audio')`),
    check(
      "mark_time_check",
      sql`(${t.time} is null) = (${t.duration} is null) and (${t.format} = 'audio') = (${t.time} is not null)`,
    ),
    check("mark_kind_check", sql`${t.kind} in ('bookmark', 'highlight')`),
    check(
      "mark_highlight_check",
      sql`(${t.kind} = 'highlight') = (${t.colour} is not null) and (${t.kind} = 'highlight' or ${t.sharedAt} is null) and (${t.kind} = 'bookmark' or ${t.format} = 'epub')`,
    ),
    check(
      "mark_colour_check",
      sql`${t.colour} in ('yellow', 'green', 'blue', 'pink')`,
    ),
  ],
);

/** Server-internal records, such as one-time data tasks and counters; phones never get it. */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** A person's audiobook player settings, each with when they changed it. */
export const playerSettings = sqliteTable("player_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  settings: text("settings", { mode: "json" })
    .$type<StampedSettings>()
    .notNull(),
});

/** A person's yearly reading goal: books and/or pages target, one row per person and year. */
export const readingGoal = sqliteTable(
  "reading_goal",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    books: integer("books"),
    pages: integer("pages"),
  },
  (t) => [
    uniqueIndex("reading_goal_user_year_idx").on(t.userId, t.year),
    check("reading_goal_year_check", sql`${t.year} between 0 and 9999`),
    check(
      "reading_goal_target_check",
      sql`${t.books} is not null or ${t.pages} is not null`,
    ),
    check(
      "reading_goal_range_check",
      sql`(${t.books} is null or ${t.books} > 0) and (${t.pages} is null or ${t.pages} > 0)`,
    ),
  ],
);

/** The link that shows a person's wishlist without signing in; none while switched off. */
export const wishlistLink = sqliteTable(
  "wishlist_link",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    // Kept readable, unlike an app password: its owner copies the link again.
    token: text("token").notNull(),
    createdAt: timestamp("created_at"),
  },
  (t) => [uniqueIndex("wishlist_link_token_idx").on(t.token)],
);

/**
 * Somebody is going to give the wished book. It shows only while the book is on
 * the wishlist, and nothing about it ever reaches the book's wisher.
 */
export const wishMark = sqliteTable(
  "wish_mark",
  {
    readingId: text("reading_id")
      .primaryKey()
      .references(() => reading.id, { onDelete: "cascade" }),
    // Made by the client that marked, which can so take its mark back.
    markId: text("mark_id").notNull(),
    // Set for a household member, to show them their own mark on any device.
    memberId: text("member_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at"),
  },
  (t) => [index("wish_mark_member_id_idx").on(t.memberId)],
);

/** App passwords for HTTP Basic authentication on OPDS feeds; phones never get it. */
export const appPassword = sqliteTable(
  "app_password",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    hash: text("hash").notNull(),
    // For KOReader, which sends the MD5 of what was typed: the SHA-256 of
    // each accepted spelling's MD5, separated by a space. Null for a password
    // from before, which cannot sync.
    keyHashes: text("key_hashes"),
    // When KOReader last sent a book that no file matched, until it sends one
    // that does.
    unknownBookAt: integer("unknown_book_at"),
    createdAt: timestamp("created_at"),
    lastUsedAt: integer("last_used_at"),
  },
  (t) => [index("app_password_user_id_idx").on(t.userId)],
);

export const keyAccesses = ["read", "write"] as const;

/** Personal keys for agents and scripts; phones never get them. */
export const apiKey = sqliteTable(
  "api_key",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    hash: text("hash").notNull().unique(),
    access: text("access", { enum: keyAccesses }).notNull(),
    createdAt: timestamp("created_at"),
    lastUsedAt: integer("last_used_at"),
  },
  (t) => [
    index("api_key_user_id_idx").on(t.userId),
    check("api_key_access_check", sql`${t.access} in ('read', 'write')`),
  ],
);

// What KOReader calls an e-book: the partial MD5 of its bytes, or the MD5 of
// its file name. Rows are only added, so that an older download still matches.
export const bookFileDigest = sqliteTable(
  "book_file_digest",
  {
    fileId: text("file_id")
      .notNull()
      .references(() => bookFile.id, { onDelete: "cascade" }),
    digest: text("digest").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.fileId, t.digest] }),
    index("book_file_digest_digest_idx").on(t.digest),
  ],
);

// The last place each KOReader device sent for a file.
export const kosyncPlace = sqliteTable(
  "kosync_place",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    fileId: text("file_id")
      .notNull()
      .references(() => bookFile.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    device: text("device").notNull(),
    // Which of the file's digests the device knows it by.
    digest: text("digest").notNull(),
    percentage: real("percentage").notNull(),
    // KOReader's own description of the place (an XPointer or a page).
    progress: text("progress").notNull(),
    reachedAt: integer("reached_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.fileId, t.deviceId] }),
    index("kosync_place_file_id_idx").on(t.fileId),
  ],
);
