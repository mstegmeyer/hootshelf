/**
 * Whether a page the user typed as their progress finishes the book, as "I
 * finished the book" does: it is the last page of the page count. A page
 * beyond it is refused, and pages the reader logs by itself never finish a
 * book. Only an entry on the current read-through while it is being read
 * finishes it.
 */
export const finishesBook = (
  page: number | null | undefined,
  pageCount: number | null | undefined,
) => page != null && !!pageCount && page === pageCount;

/**
 * Whether an entry is the one finishing gave a read-through: dated its
 * finish date, at or beyond the last page or the end of the audio. Undoing
 * the finish deletes it, and deleting it reads the book again.
 */
export const isFinalEntry = (
  entry: { date: string; page: number | null; time: number | null },
  readThrough: { endedOn: string | null },
  book: { pageCount: number | null; duration: number | null },
) =>
  readThrough.endedOn !== null &&
  entry.date === readThrough.endedOn &&
  ((!!book.pageCount && entry.page !== null && entry.page >= book.pageCount) ||
    (!!book.duration && entry.time !== null && entry.time >= book.duration));
