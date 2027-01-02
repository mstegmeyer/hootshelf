import { coverColorIndex } from "./cover-color.ts";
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

const pagesPerPixel = 14;
const narrowest = 24;
const widest = 64;
const lowest = 156;
const heights = 7;
const heightStep = 9;

/**
 * How large the back of a book is on a shelf, in pixels. The height says
 * nothing about the book: it only keeps a row from looking like a fence.
 */
export function spineSize({
  id,
  format = null,
  pageCount,
  duration,
}: {
  id: string;
  /** How it was read, where a shelf shows the reads and not the books. */
  format?: ReadFormat | null;
  pageCount: number | null;
  /** In milliseconds. */
  duration: number | null;
}): { width: number; height: number } {
  const pages = bookThickness({ format, pageCount, duration });
  return {
    width: Math.min(
      widest,
      Math.max(narrowest, Math.round(pages / pagesPerPixel)),
    ),
    height: lowest + coverColorIndex(id, heights) * heightStep,
  };
}
