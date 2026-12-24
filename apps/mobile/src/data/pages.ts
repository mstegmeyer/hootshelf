import { type Chapter, chapterAtFraction } from "@hootshelf/core";

export {
  type Chapter,
  chapterAtFraction as chapterAt,
  isAtEnd,
  mapContents,
  type PositionMark,
  pageAt,
  pagesLeftInChapter,
  percentAt,
  positionAt,
  progressionAt,
  shownPages,
  startTarget,
  type TocLink,
  totalAt,
  withoutFragment,
} from "@hootshelf/core";

const headingLength = 80;

/**
 * The chapter a search hit is shown in: the locator's title when it reads as a
 * heading, else the nearest heading of the contents before the hit. Some books
 * (Project Gutenberg) give a locator the whole of a long contents entry.
 */
export function hitChapter(
  locatorTitle: string | null,
  chapters: Chapter[],
  fraction: number | null,
): string | null {
  if (locatorTitle && locatorTitle.length <= headingLength) return locatorTitle;
  if (fraction === null) return null;
  const headings = chapters.filter(
    (chapter) => chapter.title.length <= headingLength,
  );
  const index = chapterAtFraction(headings, fraction);
  return index === null ? null : (headings[index]?.title ?? null);
}
