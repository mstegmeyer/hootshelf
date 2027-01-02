import type { HeldKey } from "../sync/held.ts";

export const heldBook = (bookId: string): HeldKey => `book:${bookId}`;
export const heldCopy = (copyId: string): HeldKey => `copy:${copyId}`;

/**
 * Of a book whose copies all go, the one `held` last: the book leaves the
 * library with it. Nothing while a copy or a file stays.
 */
export function lastToGo(
  book: { copies: { id: string }[]; files: { id: string }[] },
  held: ReadonlySet<string>,
) {
  if (book.files.length > 0) return undefined;
  const copies = new Set<string>(book.copies.map(({ id }) => heldCopy(id)));
  const going = [...held].filter((key) => copies.has(key));
  return going.length === copies.size ? going.at(-1) : undefined;
}

/** Whether the book would leave the library with this copy as well. */
export const takesBookAlong = (
  book: Parameters<typeof lastToGo>[0],
  copyId: string,
  held: ReadonlySet<string>,
) => lastToGo(book, new Set([...held, heldCopy(copyId)])) !== undefined;

/** Whether the book has nothing but one file, once the held copies are gone. */
export const isLastFile = (
  book: Parameters<typeof lastToGo>[0],
  held: ReadonlySet<string>,
) =>
  book.files.length === 1 &&
  book.copies.every(({ id }) => held.has(heldCopy(id)));

/** Whether the book is about to go, by itself or with its last copy. */
export const isLeaving = (
  book: { id: string } & Parameters<typeof lastToGo>[0],
  held: ReadonlySet<string>,
) => held.has(heldBook(book.id)) || lastToGo(book, held) !== undefined;
