import {
  type Chapter,
  chapterAtFraction,
  normalizeHref,
} from "@hootshelf/core";
import type { ShownText } from "./reader-marks.ts";

export {
  type Chapter,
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

/**
 * Index of the chapter a place is in, null before the first one and where it is
 * unknown. Of the chapters that share a file only the first has a fraction, so
 * among those it goes by which of them the page shown still has `ahead`. A
 * place without `href` is not on the page, as while the slider is dragged.
 */
export function chapterOnPage(
  chapters: Chapter[],
  place: { href?: string; fraction: number },
  shown: Pick<ShownText, "href" | "ahead"> | null,
): number | null {
  const first = chapterAtFraction(chapters, place.fraction);
  if (first === null) return null;
  const file = normalizeHref(chapters[first]?.href ?? "");
  const inFile = chapters.flatMap((chapter, index) =>
    normalizeHref(chapter.href) === file ? [{ ...chapter, index }] : [],
  );
  const last = inFile.at(-1)?.index ?? first;
  if (place.href !== undefined && normalizeHref(place.href) !== file) {
    return last;
  }
  const ahead =
    place.href !== undefined && shown && normalizeHref(shown.href) === file
      ? shown.ahead
      : undefined;
  if (!ahead) {
    return inFile.some(({ fraction }) => fraction === null) ? null : first;
  }
  const next = inFile.find(({ href }) =>
    ahead.includes(href.slice(href.indexOf("#") + 1)),
  );
  if (!next) return last;
  return next.index > 0 ? next.index - 1 : null;
}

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
