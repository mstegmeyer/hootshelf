import { asc, eq, sql } from "drizzle-orm";
import {
  copiesWithLoans,
  coverUrls,
  currentReadingStatus,
  type LibrarySource,
  orderBy,
  ownedBook,
  type ReadingStatus,
  sorts,
} from "./library.ts";
import { loadLocations, pathsOf } from "./locations.ts";
import type { Database } from "./tables.ts";

/** The books' copies as the API shows them, by book: where each is and who has it. */
export function copyDetails(
  db: Database,
  source: LibrarySource,
  bookIds: string[],
) {
  const paths = pathsOf(loadLocations(db, source));
  const copies = copiesWithLoans(db, source, bookIds);
  return new Map(
    bookIds.map((bookId) => [
      bookId,
      copies
        .filter((c) => c.bookId === bookId)
        .map((c) => ({
          id: c.id,
          format: c.format,
          note: c.note,
          location: c.locationId
            ? { id: c.locationId, path: paths.get(c.locationId) ?? [] }
            : null,
          loan:
            c.contactName !== null && c.lentSince !== null
              ? { contactName: c.contactName, startedOn: c.lentSince }
              : null,
        })),
    ]),
  );
}

/**
 * The book with its copies and files; null for an unknown id. `userId` is
 * whose reading status the books of its series show, and `isMissing` tells
 * whether a file is gone from its library folder.
 */
export function getBook(
  db: Database,
  source: LibrarySource,
  id: string,
  userId: string,
  isMissing: (
    file: { format: string; path: string },
    tracks: { path: string }[],
  ) => boolean,
) {
  const { person, audioTrack, book, bookFile, bookIdentifier, genre, series } =
    source;
  const row = db
    .select({
      book,
      createdByName: person.name,
      genre: { id: genre.id, key: genre.key, name: genre.name },
      seriesName: series.name,
    })
    .from(book)
    .leftJoin(person, eq(person.id, book.createdBy))
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(eq(book.id, id))
    .get();
  if (!row) return null;
  const identifiers = db
    .select({ isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .where(eq(bookIdentifier.bookId, id))
    .orderBy(asc(bookIdentifier.isbn13))
    .all();
  const files = db
    .select()
    .from(bookFile)
    .where(eq(bookFile.bookId, id))
    .orderBy(asc(bookFile.format))
    .all();
  const audioTracks = db
    .select({
      fileId: audioTrack.fileId,
      path: audioTrack.path,
      duration: audioTrack.duration,
    })
    .from(audioTrack)
    .innerJoin(bookFile, eq(bookFile.id, audioTrack.fileId))
    .where(eq(bookFile.bookId, id))
    .all();
  const b = row.book;
  const seriesDetail =
    b.seriesId && row.seriesName
      ? {
          id: b.seriesId,
          name: row.seriesName,
          position: b.seriesPosition,
          books: db
            .select({
              id: book.id,
              title: book.title,
              position: book.seriesPosition,
              // Both inside another `sql`: in a select from one table Drizzle
              // leaves out the table names of a field's own columns.
              inLibrary: sql`${ownedBook(source)}`.mapWith(Boolean),
              myStatus: sql<ReadingStatus | null>`${currentReadingStatus(source, userId)}`,
            })
            .from(book)
            .where(eq(book.seriesId, b.seriesId))
            .orderBy(...orderBy(source, sorts.series))
            .all(),
        }
      : null;
  return {
    id: b.id,
    title: b.title,
    subtitle: b.subtitle,
    authors: b.authors,
    // Null in a phone's copy from before narrators, until the next pull.
    narrators: b.narrators ?? [],
    sortAs: b.sortAs,
    description: b.description,
    pageCount: b.pageCount,
    duration: b.duration,
    publishedYear: b.publishedYear,
    language: b.language,
    genre: row.genre,
    series: seriesDetail,
    isbns: identifiers.map((i) => i.isbn13),
    ...coverUrls(b.id, b.coverPath, b.coverTone),
    // Books saved by older versions can hold a catalogue twice.
    sources: [...new Set(b.sources)],
    createdAt: b.createdAt,
    createdBy:
      b.createdBy && row.createdByName
        ? { id: b.createdBy, name: row.createdByName }
        : null,
    copies: copyDetails(db, source, [id]).get(id) ?? [],
    files: files.map((f) => {
      const tracks = audioTracks.filter((t) => t.fileId === f.id);
      return {
        id: f.id,
        format: f.format,
        size: f.size,
        // An audiobook is fetched by its tracks.
        url: f.format === "audio" ? null : `/api/v1/files/${f.id}`,
        path: f.path,
        isProtected: f.isProtected,
        missing: isMissing(f, tracks),
        duration:
          f.format === "audio"
            ? tracks.reduce((sum, t) => sum + t.duration, 0)
            : null,
        tracks: f.format === "audio" ? tracks.length : null,
        createdAt: f.createdAt,
      };
    }),
  };
}
