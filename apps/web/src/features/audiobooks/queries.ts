import type { BookDetail, FileDetail } from "../books/queries";

/** The book's audiobook: its one file of format "audio", if it has one. */
export const audiobookOf = (book: BookDetail): FileDetail | undefined =>
  book.files.find((file) => file.format === "audio");
