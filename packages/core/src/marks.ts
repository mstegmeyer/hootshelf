// Bookmarks: where they are in a book, and finding that place again.

import { withoutFragment } from "./pages.ts";

/** The longest note on a bookmark, in characters. */
export const maxMarkNote = 2000;

/** The longest locator stored, in characters; an EPUB's holds its passage. */
export const maxMarkLocator = 65_536;

/** Characters of a page that a bookmark keeps to find it by. */
export const pageQuoteLength = 100;

/** How long before an audiobook's bookmark a jump to it starts. */
export const markLeadMs = 10_000;

/** How long the player's button takes a new bookmark back. */
export const justMarkedMs = 10_000;

const sameMomentMs = 1000;

/** The audiobook's bookmark at this moment, so that none is set twice. */
export function markAtMoment<
  Mark extends { time: number | null; found: boolean },
>(marks: readonly Mark[], time: number): Mark | undefined {
  return marks.find(
    (mark) =>
      mark.found &&
      mark.time !== null &&
      Math.abs(mark.time - time) < sameMomentMs,
  );
}

/** A passage with the text around it, as a Readium locator holds it. */
export type Quote = { before: string; highlight: string; after: string };

/** Where a bookmark is in an EPUB: the part of a Readium locator that is kept. */
export type EpubPlace = {
  href: string;
  type: string;
  /** The chapter's title. */
  title?: string;
  locations: {
    progression: number;
    totalProgression?: number;
    /** Missing where an older app counted by the screen instead, see `epub-place.ts`. */
    byText?: boolean;
  };
  /** Text is the page's own (`textContent`), never as displayed. */
  text: Quote;
};

/** Where a bookmark is in an audiobook's chapter, to show also once the file is another one. */
export type AudioPlace = { title: string; time: number };

const skipped = /[\s\u00ad]/;

/** `text` without white space and soft hyphens, in lower case, and where each character came from. */
function bare(text: string) {
  let out = "";
  const from: number[] = [];
  for (let at = 0; at < text.length; at++) {
    const character = text[at] as string;
    if (skipped.test(character)) continue;
    const lower = character.toLowerCase();
    out += lower.length === 1 ? lower : character;
    from.push(at);
  }
  return { out, from };
}

/**
 * Finds passages in `text`, which is prepared once for all of them. `before` and
 * `after` decide between repeats; `score` is how many characters of them agree.
 */
export function quoteFinder(text: string) {
  const hay = bare(text);
  return (quote: Quote) => {
    const needle = bare(quote.highlight).out;
    if (!needle) return null;
    const before = bare(quote.before).out;
    const after = bare(quote.after).out;
    let best: { at: number; score: number } | null = null;
    for (
      let at = hay.out.indexOf(needle);
      at !== -1;
      at = hay.out.indexOf(needle, at + 1)
    ) {
      let score = 0;
      for (let i = 1; i <= before.length; i++) {
        if (hay.out[at - i] !== before[before.length - i]) break;
        score++;
      }
      for (let i = 0; i < after.length; i++) {
        if (hay.out[at + needle.length + i] !== after[i]) break;
        score++;
      }
      if (!best || score > best.score) best = { at, score };
    }
    if (!best) return null;
    return {
      start: hay.from[best.at] as number,
      end: (hay.from[best.at + needle.length - 1] as number) + 1,
      score: best.score,
    };
  };
}

export const findQuote = (text: string, quote: Quote) =>
  quoteFinder(text)(quote);

const shortPassage = 32;
const shortPassageContext = 10;

/**
 * Whether a passage found in another file is the one that was marked. A short
 * one turns up by chance, so that the text around it has to agree as well.
 */
export function isSamePassage(quote: Quote, score: number) {
  if (bare(quote.highlight).out.length >= shortPassage) return true;
  const around = bare(quote.before + quote.after).out.length;
  return score >= Math.min(shortPassageContext, around);
}

const contextLength = 200;

/** The passage from `start` to `end` with the text around it, cut as Readium cuts it. */
export function quoteAt(text: string, start: number, end: number): Quote {
  let before = text.slice(Math.max(0, start - contextLength), start);
  const firstWord = before.search(/\P{L}\p{L}/u);
  if (firstWord !== -1) before = before.slice(firstWord + 1);
  let after = text.slice(end, end + contextLength);
  const lastWord = [...after.matchAll(/\p{L}\P{L}/gu)].pop();
  if (lastWord && lastWord.index > 1)
    after = after.slice(0, lastWord.index + 1);
  return { before, highlight: text.slice(start, end), after };
}

/** What a bookmark on the page from `start` to `end` keeps; null for a page without text. */
export function pageQuote(text: string, start: number, end: number) {
  const page = text.slice(start, end);
  const first = page.search(/\S/);
  if (first === -1) return null;
  const from = start + first;
  const to = Math.min(end, from + pageQuoteLength);
  return { start: from, quote: quoteAt(text, from, to) };
}

/** Whether the passage starts on the page, whose whole text is `page.highlight`. */
export function quoteOnPage(page: Quote, quote: Quote) {
  const at = findQuote(page.before + page.highlight + page.after, quote);
  if (!at) return false;
  return (
    at.start >= page.before.length &&
    at.start < page.before.length + page.highlight.length
  );
}

/** The passage on one line, as lists show it. */
export const excerpt = (text: string) =>
  text
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();

function parseObject(json: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const isShare = (value: unknown): value is number =>
  typeof value === "number" && value >= 0 && value <= 1;

export function parseEpubPlace(json: string): EpubPlace | null {
  const place = parseObject(json);
  const locations = place?.locations as EpubPlace["locations"] | undefined;
  const text = place?.text as Quote | undefined;
  if (
    typeof place?.href !== "string" ||
    place.href === "" ||
    typeof place.type !== "string" ||
    !isShare(locations?.progression) ||
    typeof text?.before !== "string" ||
    typeof text.highlight !== "string" ||
    typeof text.after !== "string"
  ) {
    return null;
  }
  return place as unknown as EpubPlace;
}

export function parseAudioPlace(json: string): AudioPlace | null {
  const place = parseObject(json);
  return typeof place?.title === "string" &&
    typeof place.time === "number" &&
    place.time >= 0
    ? { title: place.title, time: place.time }
    : null;
}

/**
 * Whether two lengths are close enough for the times in one recording to hold
 * in the other.
 */
export const sameRecording = (before: number | null, now: number | null) =>
  before !== null && now !== null && Math.abs(before - now) <= 2000;

/** Strips any leading slash and fragment so Readium and foliate-js hrefs compare equal. */
export function normalizeHref(href: string): string {
  const withoutFrag = withoutFragment(href).replace(/^\/+/, "");
  try {
    return decodeURIComponent(withoutFrag);
  } catch {
    return withoutFrag;
  }
}

/** A bookmark as both apps hold it. */
type StoredMark = {
  format: string;
  locator: string;
  time: number | null;
  found: boolean;
};

export function markPlace(mark: Pick<StoredMark, "format" | "locator">) {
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

/** What a reader shows: the chapter's text and the part of it on the page. */
export type PageText = {
  href: string;
  text: string;
  from: number;
  to: number;
  /** Where the page starts within the chapter, and how much of it it shows, 0 to 1. */
  progression: number;
  size: number;
};

/** Whether an EPUB's bookmark is on the page shown. */
export function isOnPage(mark: StoredMark, page: PageText) {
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

const formats = ["epub", "audio", "pdf"];

/**
 * Older apps count `totalProgression` differently, so it only orders an
 * EPUB's files: each stands where the earliest of its marks is, and within it
 * the place in the file decides.
 */
function inBook<Mark extends StoredMark>(marks: readonly Mark[]) {
  const files = new Map<string, number>();
  const placed = marks.map((mark) => {
    const place = markPlace(mark);
    if (place?.format !== "epub") {
      const at = place?.format === "pdf" ? place.index : (mark.time ?? 0);
      return { mark, file: "", total: at, within: 0 };
    }
    const file = normalizeHref(place.href);
    const { totalProgression = 0, progression } = place.locations;
    files.set(file, Math.min(totalProgression, files.get(file) ?? 1));
    return { mark, file, total: totalProgression, within: progression };
  });
  return placed
    .sort(
      (a, b) =>
        formats.indexOf(a.mark.format) - formats.indexOf(b.mark.format) ||
        (files.get(a.file) ?? a.total) - (files.get(b.file) ?? b.total) ||
        a.file.localeCompare(b.file) ||
        a.within - b.within,
    )
    .map(({ mark }) => mark);
}

/** The marks as they come in the book; those a new file does not have apart. */
export function sortMarks<Mark extends StoredMark>(marks: readonly Mark[]) {
  return {
    found: inBook(marks.filter((mark) => mark.found)),
    earlier: inBook(marks.filter((mark) => !mark.found)),
  };
}
