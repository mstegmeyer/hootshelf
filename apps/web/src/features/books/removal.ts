/** A book about to be removed from the library, as far as the dialog tells. */
export type Removable = {
  id: string;
  title: string;
  copies: number;
  ebook: boolean;
  audiobook: boolean;
};

/** A book of the library list as a `Removable`. */
export function removableItem(item: {
  id: string;
  title: string;
  copyCount: number;
  ebook: boolean;
  audiobook: boolean;
}): Removable {
  const { id, title, copyCount, ebook, audiobook } = item;
  return { id, title, copies: copyCount, ebook, audiobook };
}

/** A book's detail as a `Removable`. */
export function removableBook(book: {
  id: string;
  title: string;
  copies: unknown[];
  files: { format: string }[];
}): Removable {
  return {
    id: book.id,
    title: book.title,
    copies: book.copies.length,
    ebook: book.files.some((file) => file.format !== "audio"),
    audiobook: book.files.some((file) => file.format === "audio"),
  };
}

/** What goes with the books: their copies, e-books and audiobooks. */
export function removalOf(books: Removable[]) {
  return {
    books: books.length,
    copies: books.reduce((sum, book) => sum + book.copies, 0),
    ebooks: books.filter((book) => book.ebook).length,
    audiobooks: books.filter((book) => book.audiobook).length,
  };
}

/** The title of the book a lent copy held back, when it is among `books`. */
export function lentTitle(books: Removable[], bookId: unknown) {
  return books.find((book) => book.id === bookId)?.title;
}
