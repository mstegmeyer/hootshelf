import { guessSortKey } from "@hootshelf/core";
import { and, eq, inArray, max, ne, or, type SQL, sql } from "drizzle-orm";
import {
  ApiError,
  sqliteErrorCode,
  throwConstraintConflict,
} from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import { countRows, type Db, type DbOrTx } from "../../db/client.ts";
import {
  book,
  bookFile,
  type bookFormats,
  bookIdentifier,
  copy,
  genre,
  loan,
  location,
  mark,
  reading,
  readingProgress,
  type readingStatuses,
} from "../../db/schema.ts";
import { assertGenreExists } from "../genres/service.ts";
import {
  assertSeriesExists,
  findOrCreateSeries,
  removeEmptySeries,
} from "../series/service.ts";
import { deleteCoverFiles } from "./covers.ts";
import { bookNotFound } from "./find.ts";
import { withFolded } from "./fold.ts";
import { assertNotBeyondEnd } from "./length-check.ts";

export type BookFormat = (typeof bookFormats)[number];

export type ReadingStatus = (typeof readingStatuses)[number];

export type BookInput = {
  title: string;
  subtitle?: string | null;
  authors?: string[];
  narrators?: string[];
  description?: string | null;
  pageCount?: number | null;
  duration?: number | null;
  publishedYear?: number | null;
  language?: string | null;
  genreId?: string | null;
  seriesId?: string | null;
  seriesName?: string;
  seriesPosition?: number | null;
  /** ISBN-13s as returned by `normalizeIsbn`. */
  isbns?: string[];
};

export type CopyInput = {
  locationId?: string | null;
  format?: BookFormat | null;
  note?: string | null;
};

/**
 * Whether the household owns the book that `bookId` (a qualified column,
 * written out) names: a copy or a file puts it in the Library.
 */
export const isOwned = (bookId: SQL) =>
  sql`(exists (select 1 from "copy" where "copy"."book_id" = ${bookId}) or exists (select 1 from "book_file" where "book_file"."book_id" = ${bookId}))`;

export function assertIsbnsFree(
  db: Pick<DbOrTx, "select">,
  isbns: string[],
  bookId?: string,
) {
  if (isbns.length === 0) return;
  const taken = db
    .select({ bookId: bookIdentifier.bookId })
    .from(bookIdentifier)
    .where(
      and(
        inArray(bookIdentifier.isbn13, isbns),
        bookId ? ne(bookIdentifier.bookId, bookId) : undefined,
      ),
    )
    .get();
  if (taken) {
    throw new ApiError(
      409,
      "isbn_taken",
      "A book with this ISBN already exists",
      { bookId: taken.bookId },
    );
  }
}

export function assertLocationExists(
  db: Pick<DbOrTx, "select">,
  locationId: string | null | undefined,
) {
  if (!locationId) return;
  const found = db
    .select({ id: location.id })
    .from(location)
    .where(eq(location.id, locationId))
    .get();
  if (!found) throw new ApiError(400, "bad_request", "Unknown location");
}

/** The book's columns apart from those that `withFolded` writes. */
const bookFields = (input: Partial<BookInput>) => ({
  subtitle: input.subtitle,
  description: input.description,
  pageCount: input.pageCount,
  duration: input.duration,
  publishedYear: input.publishedYear,
  language: input.language,
  genreId: input.genreId,
  seriesId: input.seriesId,
  seriesPosition: input.seriesPosition,
});

export const unique = (values: string[]) => [...new Set(values)];

function resolveBookSeries(
  tx: DbOrTx,
  input: Pick<BookInput, "seriesId" | "seriesName">,
  clock?: Clock,
): string | null | undefined {
  if (input.seriesId !== undefined && input.seriesName !== undefined) {
    throw new ApiError(
      400,
      "validation_failed",
      "seriesName: Give either seriesId or seriesName, not both",
    );
  }
  if (input.seriesName !== undefined) {
    return findOrCreateSeries(tx, input.seriesName, clock);
  }
  assertSeriesExists(tx, input.seriesId);
  return input.seriesId;
}

/**
 * Creates a book, optionally with its first copy. A non-empty `sortAs` is the
 * sort key; otherwise it is guessed from the first author. Returns the new id.
 */
export function createBook(
  db: Db,
  userId: string,
  input: BookInput & {
    id?: string;
    sortAs?: string;
    copy?: CopyInput;
    sources?: string[];
  },
  clock: Clock,
) {
  const isbns = unique(input.isbns ?? []);
  const at = clock.now();
  return db.transaction((tx) => {
    assertIsbnsFree(tx, isbns);
    assertLocationExists(tx, input.copy?.locationId);
    assertGenreExists(tx, input.genreId);
    const seriesId = resolveBookSeries(tx, input, clock);
    try {
      const created = tx
        .insert(book)
        .values({
          id: input.id,
          ...bookFields(input),
          seriesId,
          seriesPosition: seriesId ? (input.seriesPosition ?? null) : null,
          ...withFolded({
            title: input.title,
            authors: input.authors ?? [],
            narrators: input.narrators ?? [],
            sortAs: input.sortAs || guessSortKey(input.authors ?? []),
          }),
          sources: input.sources ?? [],
          createdBy: userId,
          createdAt: at,
          updatedAt: at,
        })
        .returning({ id: book.id })
        .get();
      for (const isbn13 of isbns) {
        tx.insert(bookIdentifier).values({ bookId: created.id, isbn13 }).run();
      }
      if (input.copy) {
        tx.insert(copy)
          .values({
            ...input.copy,
            bookId: created.id,
            createdBy: userId,
            createdAt: at,
          })
          .run();
      }
      return created.id;
    } catch (error) {
      throwConstraintConflict(error, {
        unique: "A conflicting book already exists",
        foreignKey: "A referenced record was removed",
        afterUnique: () => assertIsbnsFree(tx, isbns),
      });
    }
  });
}

/**
 * The sort key changes only when `sortAs` or `authors` is sent, so that other
 * edits keep a key the user corrected by hand. A non-empty `sortAs` is stored
 * as given; otherwise the key is guessed from the first author. Returns
 * whether the title or the authors changed.
 */
export function updateBook(
  db: Db,
  id: string,
  input: Partial<BookInput> & { sortAs?: string },
  clock?: Clock,
) {
  const isbns = input.isbns && unique(input.isbns);
  return db.transaction((tx) => {
    const current = tx
      .select({
        title: book.title,
        authors: book.authors,
        narrators: book.narrators,
        sortAs: book.sortAs,
        pageCount: book.pageCount,
        duration: book.duration,
        seriesId: book.seriesId,
      })
      .from(book)
      .where(eq(book.id, id))
      .get();
    if (!current) throw bookNotFound();
    if (input.duration !== undefined && input.duration !== current.duration) {
      const audiobook = tx
        .select({ id: bookFile.id })
        .from(bookFile)
        .where(and(eq(bookFile.bookId, id), eq(bookFile.format, "audio")))
        .get();
      if (audiobook) {
        throw new ApiError(
          409,
          "duration_from_audiobook",
          "The length comes from the audiobook",
        );
      }
      assertNotBeyondEnd(tx, id, input.duration);
    }
    if (
      input.pageCount !== undefined &&
      input.pageCount !== current.pageCount
    ) {
      const maxPage = tx
        .select({ page: max(readingProgress.page) })
        .from(readingProgress)
        .innerJoin(reading, eq(reading.id, readingProgress.readingId))
        .where(eq(reading.bookId, id))
        .get()?.page;
      if (
        maxPage != null &&
        (input.pageCount === null || input.pageCount < maxPage)
      ) {
        throw new ApiError(
          400,
          "beyond_last_page",
          "Progress is already logged beyond that page count",
          { page: maxPage },
        );
      }
    }
    const titleOrAuthorsChanged =
      (input.title !== undefined && input.title !== current.title) ||
      (input.authors !== undefined &&
        input.authors.join("\n") !== current.authors.join("\n"));
    if (isbns) assertIsbnsFree(tx, isbns, id);
    assertGenreExists(tx, input.genreId);
    const seriesId = resolveBookSeries(tx, input, clock);
    const nextSeriesId = seriesId !== undefined ? seriesId : current.seriesId;
    const sortAs =
      input.sortAs === undefined && input.authors === undefined
        ? current.sortAs
        : input.sortAs || guessSortKey(input.authors ?? current.authors);
    const textSent =
      input.title !== undefined ||
      input.authors !== undefined ||
      input.narrators !== undefined ||
      input.sortAs !== undefined;
    const fields = {
      ...bookFields(input),
      ...(seriesId !== undefined ? { seriesId } : {}),
      ...(nextSeriesId === null &&
      (seriesId !== undefined || input.seriesPosition !== undefined)
        ? { seriesPosition: null }
        : {}),
      ...(textSent
        ? withFolded({
            title: input.title ?? current.title,
            authors: input.authors ?? current.authors,
            narrators: input.narrators ?? current.narrators,
            sortAs,
          })
        : {}),
    };
    try {
      if (Object.values(fields).some((value) => value !== undefined)) {
        tx.update(book).set(fields).where(eq(book.id, id)).run();
      }
      // Only `editBook` changes a series, and it passes its clock.
      if (clock && current.seriesId && nextSeriesId !== current.seriesId) {
        removeEmptySeries(tx, clock, current.seriesId);
      }
      if (isbns) {
        tx.delete(bookIdentifier).where(eq(bookIdentifier.bookId, id)).run();
        for (const isbn13 of isbns) {
          tx.insert(bookIdentifier).values({ bookId: id, isbn13 }).run();
        }
      }
    } catch (error) {
      throwConstraintConflict(error, {
        unique: "A conflicting book already exists",
        foreignKey: "A referenced record was removed",
        afterUnique: () => {
          if (isbns) assertIsbnsFree(tx, isbns, id);
        },
      });
    }
    return { titleOrAuthorsChanged };
  });
}

/** Gives a book without narrators those its audiobook's files name. */
export function fillNarrators(db: Db, bookId: string, narrators: string[]) {
  if (narrators.length === 0) return;
  db.transaction((tx) => {
    const current = tx
      .select({
        title: book.title,
        authors: book.authors,
        narrators: book.narrators,
        sortAs: book.sortAs,
      })
      .from(book)
      .where(eq(book.id, bookId))
      .get();
    if (!current || current.narrators.length > 0) return;
    tx.update(book)
      .set(withFolded({ ...current, narrators }))
      .where(eq(book.id, bookId))
      .run();
  });
}

/**
 * Synchronous database half of `deleteBookIfUnreferenced`, for callers that
 * combine removing a reference and pruning the book in one transaction. The
 * caller deletes `coverPath` on disk once the transaction commits.
 */
export function deleteUnreferencedBook(
  tx: Pick<DbOrTx, "select" | "delete">,
  bookId: string,
  clock: Clock,
) {
  const referenced = (
    table:
      | typeof copy
      | typeof bookFile
      | typeof reading
      | typeof loan
      | typeof mark,
  ) => countRows(tx, table, eq(table.bookId, bookId));
  const inLibrary = referenced(copy) > 0 || referenced(bookFile) > 0;
  if (
    inLibrary ||
    referenced(reading) ||
    referenced(loan) ||
    referenced(mark)
  ) {
    return { kept: true as const, inLibrary, coverPath: null };
  }
  try {
    const deleted = tx
      .delete(book)
      .where(eq(book.id, bookId))
      .returning({ coverPath: book.coverPath, seriesId: book.seriesId })
      .get();
    removeEmptySeries(tx, clock, deleted?.seriesId ?? null);
    return {
      kept: false as const,
      inLibrary,
      coverPath: deleted?.coverPath ?? null,
    };
  } catch (error) {
    if (sqliteErrorCode(error) === "SQLITE_CONSTRAINT_FOREIGNKEY") {
      return { kept: true as const, inLibrary, coverPath: null };
    }
    throw error;
  }
}

/**
 * Deletes a book (with its ISBNs and cover) once nothing refers to it any
 * more: no copies, files, reading records, loan records or bookmarks. Call it after
 * removing any of those. Returns whether the book was kept, and whether it is
 * still in the library, with a copy or a file.
 */
export async function deleteBookIfUnreferenced(
  db: Db,
  paths: Paths,
  clock: Clock,
  bookId: string,
) {
  const { kept, inLibrary, coverPath } = db.transaction((tx) =>
    deleteUnreferencedBook(tx, bookId, clock),
  );
  if (coverPath) await deleteCoverFiles(paths, coverPath);
  return { kept, inLibrary };
}

/** Throws 404 `not_found` unless every one of `bookIds` is a book. */
export function assertBooksExist(
  tx: Pick<DbOrTx, "select">,
  bookIds: string[],
) {
  const found = tx
    .select({ id: book.id })
    .from(book)
    .where(inArray(book.id, bookIds))
    .all();
  if (found.length !== bookIds.length) throw bookNotFound();
}

/** Gives several books the genre `genreId` (null: none); `changed` counts those whose genre was another. */
export function setGenre(
  db: Db,
  input: { bookIds: string[]; genreId: string | null },
) {
  const bookIds = unique(input.bookIds);
  return db.transaction((tx) => {
    assertBooksExist(tx, bookIds);
    if (input.genreId) {
      const found = tx
        .select({ id: genre.id })
        .from(genre)
        .where(eq(genre.id, input.genreId))
        .get();
      if (!found) throw new ApiError(404, "not_found", "Genre not found");
    }
    const changing = and(
      inArray(book.id, bookIds),
      sql`${book.genreId} is not ${input.genreId}`,
    );
    const before = tx
      .select({ bookId: book.id, genreId: book.genreId })
      .from(book)
      .where(changing)
      .all();
    tx.update(book).set({ genreId: input.genreId }).where(changing).run();
    return { changed: before.length, before };
  });
}

/**
 * Takes a change of genre back: each book that still has the genre `from`
 * gets its former one. One that has it already counts as changed, as in
 * `moveCopiesBack`. One changed since, gone or whose former genre is gone
 * stays.
 */
export function setGenreBack(
  db: Db,
  input: {
    items: { bookId: string; genreId: string | null }[];
    from: string | null;
  },
) {
  return db.transaction((tx) => {
    const genres = new Set<string | null>(
      tx
        .select({ id: genre.id })
        .from(genre)
        .all()
        .map(({ id }) => id),
    ).add(null);
    let changed = 0;
    for (const { bookId, genreId } of input.items) {
      if (!genres.has(genreId)) continue;
      changed += tx
        .update(book)
        .set({ genreId })
        .where(
          and(
            eq(book.id, bookId),
            or(
              sql`${book.genreId} is ${input.from}`,
              sql`${book.genreId} is ${genreId}`,
            ),
          ),
        )
        .run().changes;
    }
    return { changed, skipped: input.items.length - changed };
  });
}
