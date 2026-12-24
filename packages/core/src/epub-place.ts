// Where a place is in an EPUB. The web reader, the phone's and the server all
// count this way, whatever the screen and the text size, so that a passage has
// one page number: a file weighs its unpacked size, and within it a place is
// the share of the file's text before it.

import { normalizeHref, type Quote } from "./marks.ts";
import type { PositionMark } from "./pages.ts";

/** Where each file of the reading order starts; `size` is 0 for one outside it (`linear="no"`). */
export function fileMarks(
  files: readonly { href: string; size: number }[],
): PositionMark[] {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let before = 0;
  return files.map(({ href, size }) => {
    const fraction = total > 0 ? before / total : 0;
    before += size;
    return { href, fraction };
  });
}

/** The share of the book before a place that has `share` of its file's text before it; null for a file not in the book. */
export function totalAt(
  files: readonly PositionMark[],
  href: string,
  share: number,
): number | null {
  const file = normalizeHref(href);
  const index = files.findIndex((mark) => normalizeHref(mark.href) === file);
  const start = files[index]?.fraction;
  if (start === undefined) return null;
  const end =
    files.slice(index).find((mark) => normalizeHref(mark.href) !== file)
      ?.fraction ?? 1;
  return start + Math.min(1, Math.max(0, share)) * (end - start);
}

/**
 * The locator a mark keeps. `progression` is for a page without text, which is
 * found again by its place on the screen.
 */
export function epubLocator(
  files: readonly PositionMark[],
  mark: {
    href: string;
    title: string | undefined;
    share: number;
    progression?: number;
    quote: Quote;
  },
) {
  return JSON.stringify({
    href: mark.href,
    type: "application/xhtml+xml",
    title: mark.title,
    locations: {
      progression: mark.progression ?? mark.share,
      totalProgression: totalAt(files, mark.href, mark.share) ?? undefined,
      byText: true,
    },
    text: mark.quote,
  });
}
