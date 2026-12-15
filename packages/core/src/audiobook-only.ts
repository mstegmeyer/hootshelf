/**
 * Whether a book's only form is its audiobook, so there are no pages to log
 * progress in. A book with a length but no file or copy is not one: it may be
 * read anywhere.
 */
export function audiobookOnly(book: {
  copies: readonly unknown[];
  files: readonly { format: string }[];
}): boolean {
  return (
    book.copies.length === 0 &&
    book.files.length > 0 &&
    book.files.every((file) => file.format === "audio")
  );
}
