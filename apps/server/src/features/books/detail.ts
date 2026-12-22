import { existsSync } from "node:fs";
import { join } from "node:path";
import { asc, eq, sql } from "drizzle-orm";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import {
  audioTrack,
  book,
  bookFile,
  bookIdentifier,
  genre,
  series,
  user,
} from "../../db/schema.ts";
import { audiobookMissing } from "../audiobooks/store.ts";
import { fileUrl } from "../files/common.ts";
import { copyDetails } from "./copies.ts";
import { coverUrls } from "./covers.ts";
import { bookNotFound } from "./find.ts";
import {
  currentReadingStatus,
  genreRef,
  ownedBook,
  seriesPositionKey,
  withoutSeriesPosition,
} from "./library.ts";
import type { ReadingStatus } from "./service.ts";

export function getBook(
  db: Db,
  { ebookDir, audiobookDir }: Paths,
  id: string,
  userId: string,
) {
  const row = db
    .select({
      book,
      createdByName: user.name,
      genre: genreRef,
      seriesName: series.name,
    })
    .from(book)
    .leftJoin(user, eq(user.id, book.createdBy))
    .leftJoin(genre, eq(genre.id, book.genreId))
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(eq(book.id, id))
    .get();
  if (!row) throw bookNotFound();
  const identifiers = db
    .select({ isbn13: bookIdentifier.isbn13 })
    .from(bookIdentifier)
    .where(eq(bookIdentifier.bookId, id))
    .orderBy(asc(bookIdentifier.isbn13))
    .all();
  const copies = copyDetails(db, [id]);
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
              inLibrary: sql`${ownedBook}`.mapWith(Boolean),
              myStatus: sql<ReadingStatus | null>`${currentReadingStatus(userId)}`,
            })
            .from(book)
            .where(eq(book.seriesId, b.seriesId))
            .orderBy(
              asc(withoutSeriesPosition),
              asc(seriesPositionKey),
              asc(book.foldedTitle),
              asc(book.id),
            )
            .all(),
        }
      : null;
  return {
    id: b.id,
    title: b.title,
    subtitle: b.subtitle,
    authors: b.authors,
    sortAs: b.sortAs,
    description: b.description,
    pageCount: b.pageCount,
    duration: b.duration,
    publishedYear: b.publishedYear,
    language: b.language,
    genre: row.genre,
    series: seriesDetail,
    isbns: identifiers.map((i) => i.isbn13),
    ...coverUrls(b.id, b.coverPath),
    sources: b.sources,
    createdAt: b.createdAt,
    createdBy:
      b.createdBy && row.createdByName
        ? { id: b.createdBy, name: row.createdByName }
        : null,
    copies: copies.get(id) ?? [],
    files: files.map((f) => {
      const tracks = audioTracks.filter((t) => t.fileId === f.id);
      return {
        id: f.id,
        format: f.format,
        size: f.size,
        url: fileUrl(f),
        path: f.path,
        isProtected: f.isProtected,
        missing:
          f.format === "audio"
            ? audiobookMissing(audiobookDir, f, tracks)
            : !existsSync(join(ebookDir, f.path)),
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
