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
