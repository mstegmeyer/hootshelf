import type { ReadFormat } from "./read-format.ts";

const minute = 60_000;
/** About as much as is read aloud in a minute. */
const pagesPerMinute = 0.62;
/** Of a book whose length nobody entered. */
const ordinaryPages = 180;

/**
 * How thick a book is on the shelf, in pages: an audiobook by its length, every
 * other one by its page count, and by the other of the two where that is missing.
 */
export function bookThickness({
  format,
  pageCount,
  duration,
}: {
  format: ReadFormat | null;
  pageCount: number | null;
  /** In milliseconds. */
  duration: number | null;
}): number {
  const heard = duration ? (duration / minute) * pagesPerMinute : null;
  const pages = pageCount || null;
  return (
    (format === "audiobook" ? (heard ?? pages) : (pages ?? heard)) ??
    ordinaryPages
  );
}
