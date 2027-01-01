import type { HeldKey } from "../../lib/held";
import { inParts } from "../library/selection";

/** A book about to be removed from the library, as far as the dialog tells. */
export type Removable = {
  id: string;
  title: string;
  copyIds: string[];
  files: { id: string; createdAt: number }[];
  ebook: boolean;
  audiobook: boolean;
};

/** A book of the library list as a `Removable`. */
export function removableItem(item: {
  id: string;
  title: string;
  copyIds: string[];
  files: { id: string; createdAt: number }[];
  ebook: boolean;
  audiobook: boolean;
}): Removable {
  const { id, title, copyIds, files, ebook, audiobook } = item;
  return { id, title, copyIds, files, ebook, audiobook };
}

/** A book's detail as a `Removable`. */
export function removableBook(book: {
  id: string;
  title: string;
  copies: { id: string }[];
  files: { id: string; format: string; createdAt: number }[];
}): Removable {
  return {
    id: book.id,
    title: book.title,
    copyIds: book.copies.map((copy) => copy.id),
    files: book.files.map(({ id, createdAt }) => ({ id, createdAt })),
    ebook: book.files.some((file) => file.format !== "audio"),
    audiobook: book.files.some((file) => file.format === "audio"),
  };
}

/** Whether files would be deleted from the disk, which nothing brings back. */
export const needsQuestion = (books: Removable[]) =>
  books.some((book) => book.files.length > 0);

export const heldBook = (bookId: string): HeldKey => `book:${bookId}`;
export const heldCopy = (copyId: string): HeldKey => `copy:${copyId}`;
export const heldFile = (fileId: string): HeldKey => `file:${fileId}`;

/**
 * Of the copies and files of a book that all go, the one `held` last: the book
 * leaves the library with it. Nothing while one of them stays.
 */
export function lastToGo(
  book: { copies: { id: string }[]; files: { id: string }[] },
  held: ReadonlySet<string>,
) {
  const contents = new Set<string>([
    ...book.copies.map((copy) => heldCopy(copy.id)),
    ...book.files.map((file) => heldFile(file.id)),
  ]);
  const going = [...held].filter((key) => contents.has(key));
  return going.length === contents.size ? going.at(-1) : undefined;
}

/** What goes with the books: their copies, e-books and audiobooks. */
export function removalOf(books: Removable[]) {
  return {
    books: books.length,
    copies: books.reduce((sum, book) => sum + book.copyIds.length, 0),
    ebooks: books.filter((book) => book.ebook).length,
    audiobooks: books.filter((book) => book.audiobook).length,
  };
}

/**
 * The request that removes the books with the copies and files the dialog
 * counted, and nothing somebody added or replaced since.
 */
export function removalRequest(books: Removable[]) {
  return {
    bookIds: books.map((book) => book.id),
    only: {
      copyIds: books.flatMap((book) => book.copyIds),
      files: books.flatMap((book) => book.files),
    },
  };
}

/**
 * What the server's answer means for the books: how many left the library,
 * and the titles of those that stay with what somebody added since.
 */
export function removalOutcome(
  books: Removable[],
  { inLibrary }: { inLibrary: string[] },
) {
  const staying = books
    .filter((book) => inLibrary.includes(book.id))
    .map((book) => book.title);
  return { removed: books.length - staying.length, staying };
}

/**
 * Removes the books, in parts where they are more than one request takes.
 * `sent` are those that were asked for before a part failed with `error`.
 */
export async function removeInParts(
  books: Removable[],
  send: (
    request: ReturnType<typeof removalRequest>,
  ) => Promise<{ inLibrary: string[] }>,
) {
  const { sent, answers, error } = await inParts(books, (part) =>
    send(removalRequest(part)),
  );
  const inLibrary = answers.flatMap((answer) => answer.inLibrary);
  return { sent, inLibrary, error };
}

/** The title of the book a lent copy held back, when it is among `books`. */
export function lentTitle(books: Removable[], bookId: unknown) {
  return books.find((book) => book.id === bookId)?.title;
}
