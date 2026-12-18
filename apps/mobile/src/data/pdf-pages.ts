import { type Chapter, pageAt, type TocLink } from "./pages.ts";

/** An outline entry as the PDF view reports it; `page` is an index from 0, missing where the entry has no destination. */
export type OutlineEntry = {
  title: string;
  page?: number;
  children: OutlineEntry[];
};

/** A PDF's locator in a saved position: its page index as text. */
export function pdfLocator(page: number): string {
  return String(page);
}

/** The page index a locator names, or null when it names none of this file's pages. */
export function parsePdfPage(
  locator: string,
  pageCount: number,
): number | null {
  if (!/^\d+$/.test(locator)) return null;
  const page = Number(locator);
  return page < pageCount ? page : null;
}

/** The contents Readium builds from a PDF's outline: links to `file.pdf#page=N`, with N counted from 1. */
export function readiumOutline(links: readonly TocLink[]): OutlineEntry[] {
  return links.map((link) => {
    const number = /#page=(\d+)$/.exec(link.href)?.[1];
    return {
      title: link.title ?? "",
      ...(number !== undefined && { page: Number(number) - 1 }),
      children: readiumOutline(link.children ?? []),
    };
  });
}

export function pdfFraction(page: number, pageCount: number): number {
  return page / pageCount;
}

/** The page index at a fraction of the file. */
export function pdfPageAt(fraction: number, pageCount: number): number {
  return pageAt(fraction, pageCount) - 1;
}

/** Where a saved position opens: its page while the file has it, else the page at its fraction (a replaced file). */
export function pdfStartPage(
  start: { locator: string; fraction: number },
  pageCount: number,
): number {
  return (
    parsePdfPage(start.locator, pageCount) ??
    pdfPageAt(start.fraction, pageCount)
  );
}

/** The part of the file a spread from `first` to `last` shows, as the reader's visible range. */
export function pdfRange(
  first: number,
  last: number,
  pageCount: number,
): { start: number; end: number } {
  return { start: first / pageCount, end: (last + 1) / pageCount };
}

function firstPage(entry: OutlineEntry, pageCount: number): number | null {
  if (
    entry.page !== undefined &&
    Number.isInteger(entry.page) &&
    entry.page >= 0 &&
    entry.page < pageCount
  ) {
    return entry.page;
  }
  for (const child of entry.children) {
    const page = firstPage(child, pageCount);
    if (page !== null) return page;
  }
  return null;
}

/** The outline as contents entries with the page each leads to. */
export function outlineChapters(
  outline: readonly OutlineEntry[],
  pageCount: number,
): Chapter[] {
  const chapters: Chapter[] = [];
  const walk = (entries: readonly OutlineEntry[], depth: number) => {
    for (const entry of entries) {
      const title = entry.title.trim().replace(/\s+/g, " ");
      const page = firstPage(entry, pageCount);
      if (page === null) continue;
      if (title) {
        chapters.push({
          title,
          href: pdfLocator(page),
          depth,
          fraction: pdfFraction(page, pageCount),
        });
      }
      walk(entry.children, title ? depth + 1 : depth);
    }
  };
  walk(outline, 0);
  return chapters;
}
