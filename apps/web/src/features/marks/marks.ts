import { findQuote, parseAudioPlace, parseEpubPlace } from "@hootshelf/core";
import { normalizeHref } from "../reader/locator";
import type { BookMarks } from "./queries";

export type Mark = BookMarks[number];

/** What the reader shows: the chapter's text and the part of it on the page. */
export type PageText = {
  href: string;
  text: string;
  from: number;
  to: number;
  /** Where the page starts within the chapter, and how much of it it shows, 0 to 1. */
  progression: number;
  size: number;
};

export function markPlace(mark: Mark) {
  if (mark.format === "epub") {
    const place = parseEpubPlace(mark.locator);
    return place && { format: "epub" as const, ...place };
  }
  if (mark.format === "pdf") {
    return { format: "pdf" as const, index: Number(mark.locator) };
  }
  const place = parseAudioPlace(mark.locator);
  return place && { format: "audio" as const, ...place };
}

/** Whether an EPUB's bookmark is on the page shown. */
export function isOnPage(mark: Mark, page: PageText) {
  const place = mark.found ? markPlace(mark) : null;
  if (
    place?.format !== "epub" ||
    normalizeHref(place.href) !== normalizeHref(page.href)
  ) {
    return false;
  }
  if (!place.text.highlight) {
    const { progression } = place.locations;
    return (
      progression >= page.progression &&
      progression < page.progression + page.size
    );
  }
  const at = findQuote(page.text, place.text);
  return at !== null && at.start >= page.from && at.start < page.to;
}

const formats = ["epub", "audio", "pdf"] as const;

function position(mark: Mark) {
  const place = markPlace(mark);
  if (place?.format === "epub") return place.locations.totalProgression ?? 0;
  if (place?.format === "pdf") return place.index;
  return mark.time ?? 0;
}

/** The marks as they come in the book; those a new file does not have apart. */
export function sortMarks(marks: readonly Mark[]) {
  const sorted = [...marks].sort(
    (a, b) =>
      formats.indexOf(a.format) - formats.indexOf(b.format) ||
      position(a) - position(b),
  );
  return {
    found: sorted.filter((mark) => mark.found),
    earlier: sorted.filter((mark) => !mark.found),
  };
}
