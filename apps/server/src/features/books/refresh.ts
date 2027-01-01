import { asc, eq, max } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Catalogues, Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import {
  book,
  bookIdentifier,
  copy,
  genre,
  reading,
  readingProgress,
} from "../../db/schema.ts";
import { writeIntoEpub } from "../ebooks/store.ts";
import { moveAfterEdit } from "../files/check-names.ts";
import { guessBinding } from "../metadata/guess-binding.ts";
import { guessGenre } from "../metadata/guess-genre.ts";
import {
  downloadCover,
  isAllowedCoverUrl,
  isOn,
  lookupIsbn,
  merge,
} from "../metadata/service.ts";
import type { Candidate } from "../metadata/source.ts";
import { saveCover } from "./covers.ts";
import { type BookInput, updateBook } from "./service.ts";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The book's ISBNs looked up and combined, like a lookup when adding. */
async function lookUp(catalogues: Catalogues, isbns: string[]) {
  let unreachable = false;
  const found: Candidate[] = [];
  for (const isbn13 of isbns) {
    const result = await lookupIsbn(catalogues, isbn13);
    if (result === "unavailable") unreachable = true;
    else if (result !== "not_found") found.push(result);
  }
  const [base, ...rest] = found;
  if (base) return rest.reduce(merge, base);
  if (unreachable) {
    throw new ApiError(
      502,
      "metadata_unavailable",
      "No metadata source could be reached",
    );
  }
  throw new ApiError(404, "metadata_not_found", "No source knows this book");
}

/** What the settings keep a cover lookup from asking. */
export function notAskedForCovers(catalogues: Catalogues) {
  return [
    !isOn("openlibrary", catalogues) && "Open Library (turned off)",
    !isOn("googlebooks", catalogues)
      ? "Google Books (turned off)"
      : !catalogues.googleBooksApiKey && "Google Books (no API key)",
    !isOn("dnb", catalogues)
      ? "DNB (turned off)"
      : !catalogues.dnbCovers && "DNB covers (turned off)",
  ].filter(Boolean);
}

/**
 * Looks up the book's ISBNs in turn and stores the first cover the catalogues
 * have, also in its EPUB. 404 `cover_not_found` when none has one, 502
 * `metadata_unavailable` when a lookup could not reach them.
 */
export async function lookUpCover(
  db: Db,
  paths: Paths,
  catalogues: Catalogues,
  bookId: string,
) {
  const exists = db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!exists) throw new ApiError(404, "not_found", "Book not found");
  const identifiers = db
    .select({ isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .where(eq(bookIdentifier.bookId, bookId))
    .orderBy(asc(bookIdentifier.isbn13))
    .all();
  let unreachable = false;
  let stored = false;
  for (const { isbn13 } of identifiers) {
    const found = await lookupIsbn(catalogues, isbn13);
    if (found === "unavailable") unreachable = true;
    if (typeof found === "string" || !found.coverUrl) continue;
    try {
      const { bytes } = await downloadCover(catalogues, found.coverUrl);
      await saveCover(db, paths, bookId, bytes);
      stored = true;
      break;
    } catch (error) {
      console.warn(`Cover ${found.coverUrl} not stored: ${error}`);
    }
  }
  if (stored) {
    await writeIntoEpub(db, paths, bookId, { cover: true });
    return;
  }
  if (unreachable) {
    throw new ApiError(
      502,
      "metadata_unavailable",
      "No metadata source could be reached",
    );
  }
  const notAsked = notAskedForCovers(catalogues).join(", ");
  throw new ApiError(
    404,
    "cover_not_found",
    [
      "No catalogue has a cover for this book",
      notAsked && `Not asked: ${notAsked}`,
      isOn("openlibrary", catalogues) &&
        'A search by title may find one: "Choose cover" in the app, or look_up_covers for an assistant',
    ]
      .filter(Boolean)
      .join(". "),
  );
}

/**
 * Stores a cover that the catalogues offered, also in the book's EPUB. 400
 * `validation_failed` for an address of anyone else, 502
 * `metadata_unavailable` when the image does not come.
 */
export async function chooseCover(
  db: Db,
  paths: Paths,
  catalogues: Catalogues,
  bookId: string,
  coverUrl: string,
) {
  const exists = db
    .select({ id: book.id })
    .from(book)
    .where(eq(book.id, bookId))
    .get();
  if (!exists) throw new ApiError(404, "not_found", "Book not found");
  if (!isAllowedCoverUrl(catalogues, new URL(coverUrl))) {
    throw new ApiError(
      400,
      "validation_failed",
      "url: not a cover of the catalogues",
    );
  }
  const { bytes } = await downloadCover(catalogues, coverUrl).catch((error) => {
    console.warn(`Cover ${coverUrl} not loaded: ${error}`);
    throw new ApiError(
      502,
      "metadata_unavailable",
      "The cover could not be loaded",
    );
  });
  await saveCover(db, paths, bookId, bytes);
  await writeIntoEpub(db, paths, bookId, { cover: true });
}

/**
 * What the catalogues say about the book's ISBNs that may replace its details:
 * `changes` holds only what differs. What they lack, a page count below a
 * logged page and a genre that the household does not have are left out.
 */
export async function catalogueChanges(
  db: Db,
  catalogues: Catalogues,
  bookId: string,
) {
  const current = db.select().from(book).where(eq(book.id, bookId)).get();
  if (!current) throw new ApiError(404, "not_found", "Book not found");
  const isbns = db
    .select({ isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .where(eq(bookIdentifier.bookId, bookId))
    .orderBy(asc(bookIdentifier.isbn13))
    .all()
    .map((row) => row.isbn13);
  if (isbns.length === 0) {
    throw new ApiError(404, "metadata_not_found", "The book has no ISBN");
  }
  const found = await lookUp(catalogues, isbns);

  const guessed = guessGenre(found.categories, found.subtitle).genre;
  const genreId = guessed
    ? db
        .select({ id: genre.id })
        .from(genre)
        .where(eq(genre.key, guessed))
        .get()?.id
    : undefined;
  const maxPage = db
    .select({ page: max(readingProgress.page) })
    .from(readingProgress)
    .innerJoin(reading, eq(reading.id, readingProgress.readingId))
    .where(eq(reading.bookId, bookId))
    .get()?.page;
  const safePageCount =
    found.pageCount != null && (maxPage == null || found.pageCount >= maxPage)
      ? found.pageCount
      : undefined;
  const replacements: Partial<BookInput> = {
    title: found.title,
    subtitle: found.subtitle ?? undefined,
    authors: found.authors.length > 0 ? found.authors : undefined,
    description: found.description ?? undefined,
    pageCount: safePageCount,
    publishedYear: found.publishedYear ?? undefined,
    language: found.language ?? undefined,
    genreId,
  };
  // Only what differs is sent, so unchanged authors keep a hand-made "Sort as".
  const changes = Object.fromEntries(
    Object.entries(replacements).filter(
      ([key, value]) =>
        value !== undefined &&
        !same(value, current[key as keyof typeof current]),
    ),
  ) as Partial<BookInput>;
  return { current, isbns, found, changes };
}

/**
 * Replaces the book's details with what the catalogues say about its ISBNs:
 * metadata, cover and genre, and with a single ISBN the copies' format, then
 * keeps the book's files in step. What the catalogues lack keeps its value.
 */
export async function refreshFromCatalogue(
  db: Db,
  paths: Paths,
  catalogues: Catalogues,
  bookId: string,
) {
  const { isbns, found, changes } = await catalogueChanges(
    db,
    catalogues,
    bookId,
  );
  // Which copy is which edition is unknown once the book has several ISBNs.
  const format = isbns.length === 1 ? guessBinding(found.bindings) : null;
  const { titleOrAuthorsChanged } = db.transaction((tx) => {
    const result = updateBook(db, bookId, changes);
    tx.update(book)
      .set({ sources: found.sources })
      .where(eq(book.id, bookId))
      .run();
    if (format) {
      tx.update(copy).set({ format }).where(eq(copy.bookId, bookId)).run();
    }
    return result;
  });

  let coverStored = false;
  if (found.coverUrl) {
    try {
      const { bytes } = await downloadCover(catalogues, found.coverUrl);
      await saveCover(db, paths, bookId, bytes);
      coverStored = true;
    } catch (error) {
      console.warn(`Cover ${found.coverUrl} not stored: ${error}`);
    }
  }
  await moveAfterEdit({ db, paths }, bookId);
  if (titleOrAuthorsChanged || coverStored) {
    await writeIntoEpub(db, paths, bookId, { cover: coverStored });
  }
}
