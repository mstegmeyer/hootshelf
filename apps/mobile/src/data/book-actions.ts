import { opensHere } from "./downloads.ts";
import type { bookFile } from "./schema.ts";

type FileFormat = (typeof bookFile.$inferSelect)["format"];
type ActionFile = { format: FileFormat; isProtected: boolean };

/**
 * What the row under a book's header offers: its audiobook to listen to, and
 * the e-book that opens on this device to read, the EPUB when there are both;
 * each null when the book has none. The file rows keep their own buttons.
 */
export function headerActions<File extends ActionFile>(
  files: readonly File[],
  device: { opensPdf: boolean },
): { listen: File | null; read: File | null } {
  const ebooks = files.filter(
    (file) => file.format !== "audio" && opensHere(file, device),
  );
  return {
    listen: files.find((file) => file.format === "audio") ?? null,
    read:
      ebooks.find((file) => file.format === "epub") ??
      ebooks.find((file) => file.format === "pdf") ??
      null,
  };
}

/** What the book's page offers to add, in the one line under its sections. */
export type MissingItem = "copy" | "ebook";

/**
 * The book's sections that are empty, in their order on the page. The phone
 * cannot add an audiobook, so a book without one asks for nothing there.
 */
export function missingItems(book: {
  copies: readonly unknown[];
  files: readonly { format: FileFormat }[];
}): MissingItem[] {
  const items: MissingItem[] = [];
  if (book.copies.length === 0) items.push("copy");
  if (!book.files.some((file) => file.format !== "audio")) items.push("ebook");
  return items;
}
