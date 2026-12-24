// Bookmarks: where they are in a book, and finding that place again.

/** The longest note on a bookmark, in characters. */
export const maxMarkNote = 2000;

/** Characters of a page that a bookmark keeps to find it by. */
export const pageQuoteLength = 100;

/** How long before an audiobook's bookmark a jump to it starts. */
export const markLeadMs = 10_000;

/** How long the player's button takes a new bookmark back. */
export const justMarkedMs = 10_000;

/** A passage with the text around it, as a Readium locator holds it. */
export type Quote = { before: string; highlight: string; after: string };

/** Where a bookmark is in an EPUB: the part of a Readium locator that is kept. */
export type EpubPlace = {
  href: string;
  type: string;
  /** The chapter's title. */
  title?: string;
  locations: { progression: number; totalProgression?: number };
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
 * Where the passage is in `text`; `before` and `after` decide between repeats.
 * `score` is how many characters of them agree.
 */
export function findQuote(text: string, quote: Quote) {
  const hay = bare(text);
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
