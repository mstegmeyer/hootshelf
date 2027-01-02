import { audiobookOnly } from "./audiobook-only.ts";

export type MainAction = "listen" | "read" | "log" | "start" | "get";

/**
 * What a book's page offers first. `reading` is the person's current one; a
 * book borrowed from somebody is at home without a copy of it.
 */
export function mainAction(
  book: {
    copies: readonly unknown[];
    files: readonly { format: string }[];
    borrowedFrom?: string | null;
  },
  reading: { status: string; time: number | null } | null,
): MainAction {
  const audio = book.files.some((file) => file.format === "audio");
  const ebook = book.files.some((file) => file.format !== "audio");
  const onlyAudio = audiobookOnly(book) && !book.borrowedFrom;
  if (reading?.status === "reading") {
    if (audio && (reading.time !== null || onlyAudio)) return "listen";
    return ebook ? "read" : "log";
  }
  if (onlyAudio) return "listen";
  if (ebook) return "read";
  return book.copies.length > 0 || book.borrowedFrom ? "start" : "get";
}
