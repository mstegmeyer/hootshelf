import { percent } from "./percent.ts";
/** A contents entry as Readium gives it (`Link`). */
export type TocLink = { href: string; title?: string; children?: TocLink[] };
/** One of Readium's positions: its file and its total progression. */
export type PositionMark = { href: string; fraction: number };
/** A contents entry, flattened; `fraction` is where it starts, null where that is unknown. */
export type Chapter = {
  title: string;
  href: string;
  depth: number;
  fraction: number | null;
};

const EPSILON = 1e-9;

export function withoutFragment(href: string): string {
  const cut = href.indexOf("#");
  return cut === -1 ? href : href.slice(0, cut);
}

export function mapContents(
  contents: TocLink[],
  positions: PositionMark[],
): Chapter[] {
  const firstPosition = new Map<string, number>();
  for (const { href, fraction } of positions) {
    if (!firstPosition.has(href)) firstPosition.set(href, fraction);
  }
  const filesSeen = new Set<string>();
  const chapters: Chapter[] = [];
  const walk = (links: TocLink[], depth: number) => {
    for (const link of links) {
      const title = link.title?.trim();
      if (title) {
        const file = withoutFragment(link.href);
        const first = !filesSeen.has(file);
        filesSeen.add(file);
        chapters.push({
          title,
          href: link.href,
          depth,
          fraction: first ? (firstPosition.get(file) ?? null) : null,
        });
      }
      if (link.children) walk(link.children, title ? depth + 1 : depth);
    }
  };
  walk(contents, 0);
  return chapters;
}

/** The tolerance counts a fraction made from a page boundary (15 / 44) as that page, not the one before. */
export function pageAt(fraction: number, pageCount: number): number {
  return Math.min(
    pageCount,
    Math.max(1, Math.floor(fraction * pageCount + EPSILON) + 1),
  );
}

/**
 * The whole percent of the book at a place. With a page count it is the page
 * reached over the count, as the book page measures a logged page; without
 * one, the place itself.
 */
export function percentAt(
  fraction: number,
  pageCount: number | null = null,
): number {
  if (pageCount !== null && pageCount > 0) {
    return percent(pageAt(fraction, pageCount), pageCount);
  }
  return Math.min(100, Math.max(0, Math.round(fraction * 100)));
}

/** Index of the chapter the fraction is in, or null before the first placed entry. */
export function chapterAtFraction(
  chapters: Chapter[],
  fraction: number,
): number | null {
  let found: number | null = null;
  let foundFraction = -Infinity;
  chapters.forEach((chapter, index) => {
    if (
      chapter.fraction !== null &&
      chapter.fraction <= fraction + EPSILON &&
      chapter.fraction >= foundFraction
    ) {
      found = index;
      foundFraction = chapter.fraction;
    }
  });
  return found;
}

/**
 * The chapter the fraction is in, when that is certain: only a file's first
 * contents entry has a place, so where further ones share its file, any of
 * them may be the one.
 */
export function certainChapterAt(
  chapters: Chapter[],
  fraction: number,
): string | undefined {
  const index = chapterAtFraction(chapters, fraction);
  const chapter = index === null ? undefined : chapters[index];
  if (!chapter) return undefined;
  const file = withoutFragment(chapter.href);
  const shared = chapters.some(
    (other) => other !== chapter && withoutFragment(other.href) === file,
  );
  return shared ? undefined : chapter.title;
}

export function pagesLeftInChapter(
  chapters: Chapter[],
  fraction: number,
  pageCount: number,
): number | null {
  const current = chapterAtFraction(chapters, fraction);
  const next = chapters[current === null ? 0 : current + 1];
  if (next === undefined) {
    return Math.max(1, pageCount + 1 - pageAt(fraction, pageCount));
  }
  if (next.fraction === null || next.fraction <= fraction) return null;
  return Math.max(
    1,
    pageAt(next.fraction, pageCount) - pageAt(fraction, pageCount),
  );
}

export function shownPages(
  range: { start: number; end: number },
  pageCount: number,
  columns: 1 | 2,
): { first: number; last: number } {
  const first = pageAt(range.start, pageCount);
  if (columns === 1) return { first, last: first };
  const last = Math.max(
    first,
    pageAt(Math.max(range.start, range.end - EPSILON), pageCount),
  );
  return { first, last };
}

export function isAtEnd(range: { end: number }): boolean {
  return range.end >= 1 - 1e-6;
}

/** Index of the last position at or before the fraction (0 when none is). */
export function positionAt(
  positions: PositionMark[],
  fraction: number,
): number {
  let found = 0;
  positions.forEach((position, index) => {
    if (position.fraction <= fraction + EPSILON) found = index;
  });
  return found;
}

/**
 * How far into its file a fraction of the book lies (0 to 1), by where the
 * files start. Readium's positions can be as coarse as one per file, and a
 * jump to such a position would land at the file's start.
 */
export function progressionAt(
  positions: PositionMark[],
  fraction: number,
): number {
  const index = positionAt(positions, fraction);
  const href = positions[index]?.href;
  let first = index;
  while (first > 0 && positions[first - 1]?.href === href) first -= 1;
  const next = positions
    .slice(index)
    .find((position) => position.href !== href);
  const start = positions[first]?.fraction ?? 0;
  const end = next?.fraction ?? 1;
  if (end <= start) return 0;
  return Math.min(1, Math.max(0, (fraction - start) / (end - start)));
}

/** "locator" when the saved place's file is in the book, else the position to open at instead. */
export function startTarget(
  start: { href: string | null; fraction: number },
  positions: PositionMark[],
): "locator" | number {
  if (start.href !== null) {
    const file = withoutFragment(start.href);
    if (positions.some((position) => position.href === file)) return "locator";
  }
  return positionAt(positions, start.fraction);
}

/**
 * Fraction of the book to open at when no saved position exists yet,
 * falling back to the latest logged page if the book has a page count.
 */
export function startFractionFromProgress(
  latestPage: number | null,
  pageCount: number | null,
): number | null {
  if (latestPage === null || pageCount === null || pageCount <= 0) return null;
  if (latestPage <= 1 || latestPage >= pageCount) return null;
  return Math.min(1, Math.max(0, (latestPage - 1) / pageCount));
}
