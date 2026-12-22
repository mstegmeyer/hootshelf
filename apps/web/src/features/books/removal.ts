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

/** The title of the book a lent copy held back, when it is among `books`. */
export function lentTitle(books: Removable[], bookId: unknown) {
  return books.find((book) => book.id === bookId)?.title;
}
