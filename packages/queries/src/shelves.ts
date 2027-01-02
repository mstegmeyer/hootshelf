import { asc, inArray } from "drizzle-orm";
import {
  copiesWithLoans,
  coverUrls,
  type LibraryFilters,
  type LibrarySort,
  type LibrarySource,
  librarySort,
  libraryWhere,
  orderBy,
} from "./library.ts";
import type { Database } from "./tables.ts";

/**
 * Where every copy of the books that match `filters` stands, the books in the
 * order of the Library. A matching book comes with all its copies and files,
 * also those a filter for a place or a format did not ask for, so that
 * removing it can say what goes with it.
 */
export function libraryShelves(
  db: Database,
  source: LibrarySource,
  userId: string,
  filters: LibraryFilters & { sort?: LibrarySort },
) {
  const { book, bookFile } = source;
  const matches = libraryWhere(db, source, userId, filters);
  const books = db
    .select({
      id: book.id,
      title: book.title,
      authors: book.authors,
      pageCount: book.pageCount,
      duration: book.duration,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(book)
    .where(matches)
    .orderBy(...orderBy(source, librarySort(filters)))
    .all();
  const matching = db.select({ id: book.id }).from(book).where(matches);
  const files = db
    .select({
      id: bookFile.id,
      bookId: bookFile.bookId,
      format: bookFile.format,
      createdAt: bookFile.createdAt,
    })
    .from(bookFile)
    .where(inArray(bookFile.bookId, matching))
    .orderBy(asc(bookFile.format), asc(bookFile.id))
    .all();
  return {
    books: books.map(({ coverPath, coverTone, ...row }) => ({
      ...row,
      thumbnailUrl: coverUrls(row.id, coverPath, coverTone).thumbnailUrl,
    })),
    copies: copiesWithLoans(db, source, matching).map((c) => ({
      id: c.id,
      bookId: c.bookId,
      locationId: c.locationId,
      lent:
        c.loanId !== null && c.contactName !== null
          ? { loanId: c.loanId, name: c.contactName, dueOn: c.dueOn }
          : null,
    })),
    files,
  };
}
