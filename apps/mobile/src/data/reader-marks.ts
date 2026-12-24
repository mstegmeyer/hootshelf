// What the reader's bookmark button goes by: whether the page shown has a
// bookmark, and what one set there keeps.

import {
  epubLocator,
  isOnPage,
  normalizeHref,
  type PositionMark,
  pageQuote,
} from "@hootshelf/core";
import type { Mark } from "./marks.ts";

/** The text an EPUB's page shows, with what surrounds it in its file. */
export type ShownText = {
  /** The place the text was read at, which it may trail by a moment. */
  href: string;
  progression: number;
  before: string;
  text: string;
  after: string;
  /** Where the page starts in the file's text, and how long that text is. */
  from: number;
  length: number;
  /** The fragments of the contents entries that begin after the page; missing where the page shows neither text nor a picture. */
  ahead?: string[];
};

/** Where the reader is: a Readium locator as JSON. */
type Place = { locator: string };

type Locator = {
  href: string;
  locations?: { progression?: number };
};

const locatorOf = (place: Place) => JSON.parse(place.locator) as Locator;

/**
 * Whether the text is that of the page the reader is at. Right after a turn or
 * a jump it is still the one before.
 */
export function showsPlace(place: Place, shown: ShownText) {
  const { href, locations } = locatorOf(place);
  return (
    normalizeHref(href) === normalizeHref(shown.href) &&
    Math.abs((locations?.progression ?? 0) - shown.progression) < 1e-6
  );
}

/** The bookmark on an EPUB's page, none while its text is still to come. */
export function markOnPage(
  marks: readonly Mark[],
  place: Place,
  shown: ShownText,
) {
  if (!showsPlace(place, shown)) return undefined;
  const { locations } = locatorOf(place);
  const page = {
    href: shown.href,
    text: shown.before + shown.text + shown.after,
    from: shown.before.length,
    to: shown.before.length + shown.text.length,
    progression: locations?.progression ?? 0,
    // Only a page without text goes by this, and it is where its mark was set.
    size: 0.001,
  };
  return marks.find((mark) => isOnPage(mark, page));
}

/** The locator of a bookmark set on an EPUB's page; `files` is where the book's files start. */
export function epubMarkLocator(
  files: readonly PositionMark[],
  place: Place,
  shown: ShownText,
  chapter: string | undefined,
) {
  const { href, locations } = locatorOf(place);
  const { before, text, after, from, length } = shown;
  const pageEnd = before.length + text.length;
  const found = pageQuote(before + text + after, before.length, pageEnd);
  const title = chapter;
  if (!found) {
    const progression = locations?.progression ?? 0;
    const share = length > 0 ? from / length : progression;
    const quote = { before: "", highlight: "", after: "" };
    return epubLocator(files, { href, title, share, progression, quote });
  }
  const start = from + found.start - before.length;
  return epubLocator(files, {
    href,
    title,
    share: start / length,
    quote: found.quote,
  });
}
