// Highlights: their colours, joining overlapping ones, and the export as text.

import { clock } from "./duration.ts";
import {
  excerpt,
  markPlace,
  maxMarkLocator,
  maxMarkNote,
  normalizeHref,
  parseEpubPlace,
  type Quote,
  quoteAt,
  quoteFinder,
  sortMarks,
} from "./marks.ts";
import { pageAt } from "./pages.ts";

export const highlightColours = ["yellow", "green", "blue", "pink"] as const;
export type HighlightColour = (typeof highlightColours)[number];

/**
 * What is behind highlighted text, per reader theme: 1.3:1 against the paper,
 * and the text stays readable on it.
 */
export const highlightTints: Record<
  "light" | "sepia" | "dark",
  Record<HighlightColour, string>
> = {
  light: {
    yellow: "#feda4b",
    green: "#c2e3c9",
    blue: "#c7dcf4",
    pink: "#f6cfdf",
  },
  sepia: {
    yellow: "#e9c886",
    green: "#b9d7b0",
    blue: "#c2d0dc",
    pink: "#f0c3c7",
  },
  dark: {
    yellow: "#5f5214",
    green: "#2b5138",
    blue: "#304a69",
    pink: "#5f364a",
  },
};

type Highlight = {
  locator: string;
  colour: HighlightColour | null;
  note: string | null;
};

/**
 * What a selection from `start` to `end` of a chapter's `text` becomes, given
 * the highlights of that chapter: nothing for white space, the one that covers
 * it already, or a new one that takes the place of those it overlaps.
 */
export function planHighlight<Mark extends Highlight>(
  text: string,
  selection: { start: number; end: number },
  highlights: readonly Mark[],
  colour: HighlightColour,
):
  | null
  | { kind: "same"; mark: Mark }
  | {
      kind: "add";
      start: number;
      quote: Quote;
      colour: HighlightColour;
      note: string | null;
      replaced: Mark[];
    } {
  const selected = text.slice(selection.start, selection.end);
  if (!selected.trim()) return null;
  let start = selection.start + selected.length - selected.trimStart().length;
  let end = selection.end - (selected.length - selected.trimEnd().length);

  const find = quoteFinder(text);
  const overlapping = highlights
    .flatMap((mark) => {
      const place = parseEpubPlace(mark.locator);
      const at = place && find(place.text);
      return at && at.start < end && start < at.end ? [{ mark, at }] : [];
    })
    .sort((a, b) => a.at.start - b.at.start);
  const covering = overlapping.find(
    ({ at }) => at.start <= start && end <= at.end,
  );
  if (covering && overlapping.length === 1) {
    return { kind: "same", mark: covering.mark };
  }
  for (const { at } of overlapping) {
    start = Math.min(start, at.start);
    end = Math.max(end, at.end);
  }
  const replaced = overlapping.map(({ mark }) => mark);
  return {
    kind: "add",
    start,
    quote: quoteAt(text, start, end),
    colour: replaced[0]?.colour ?? colour,
    note:
      replaced
        .map((mark) => mark.note)
        .filter(Boolean)
        .join("\n\n") || null,
    replaced,
  };
}

/**
 * `planHighlight` for a selection in the file at `href`, among all marks of the
 * book, with the locator of a new highlight. `totalProgression` is that of the
 * page it was made on. "tooLong" for one that could not be stored.
 */
export function planSelection<
  Mark extends Highlight & { kind: string; found: boolean },
>(
  marks: readonly Mark[],
  selection: { href: string; text: string; start: number; end: number },
  colour: HighlightColour,
  page: { chapter: string | undefined; totalProgression: number },
) {
  const { href, text } = selection;
  const inFile = marks.filter(
    (mark) =>
      mark.kind === "highlight" &&
      mark.found &&
      normalizeHref(parseEpubPlace(mark.locator)?.href ?? "") ===
        normalizeHref(href),
  );
  const plan = planHighlight(text, selection, inFile, colour);
  if (plan?.kind !== "add") return plan;
  if ((plan.note?.length ?? 0) > maxMarkNote) {
    return { kind: "tooLong" as const, what: "notes" as const };
  }
  const added = {
    ...plan,
    locator: JSON.stringify({
      href,
      type: "application/xhtml+xml",
      title: page.chapter,
      locations: {
        progression: plan.start / text.length,
        totalProgression: Math.min(
          page.totalProgression,
          ...plan.replaced.map(
            (mark) =>
              parseEpubPlace(mark.locator)?.locations.totalProgression ?? 1,
          ),
        ),
      },
      text: plan.quote,
    }),
  };
  return added.locator.length > maxMarkLocator
    ? { kind: "tooLong" as const, what: "passage" as const }
    : added;
}

type ExportedMark = Highlight & {
  kind: string;
  format: string;
  time: number | null;
  found: boolean;
};

/**
 * The highlights and the noted bookmarks of a book as Markdown, in book order
 * with those of an earlier file last; null when there are none.
 */
export function marksMarkdown<Mark extends ExportedMark>({
  title,
  authors,
  pageCount,
  marks,
  labels,
}: {
  title: string;
  authors: readonly string[];
  pageCount: number | null;
  marks: readonly Mark[];
  labels: {
    earlier: string;
    page: (page: number) => string;
    colours: Record<HighlightColour, string>;
  };
}): string | null {
  const exported = marks.filter(
    (mark) => mark.kind === "highlight" || mark.note,
  );
  if (exported.length === 0) return null;

  const blocks = [
    [`# ${title}`, authors.join(", ")].filter(Boolean).join("\n"),
  ];
  const entry = (mark: Mark) => {
    const place = markPlace(mark);
    const chapter = place && place.format !== "pdf" ? place.title : undefined;
    const passage =
      place?.format === "epub" ? excerpt(place.text.highlight) : "";
    if (passage) blocks.push(`> ${passage}`);
    if (mark.note) blocks.push(mark.note);
    const total =
      place?.format === "epub" ? place.locations.totalProgression : undefined;
    const where =
      place?.format === "audio"
        ? clock(place.time)
        : place?.format === "pdf"
          ? labels.page(place.index + 1)
          : !mark.found
            ? chapter
            : total !== undefined && pageCount
              ? labels.page(pageAt(total, pageCount))
              : undefined;
    const meta = [where, mark.colour && labels.colours[mark.colour]]
      .filter(Boolean)
      .join(" · ");
    if (meta) blocks.push(meta);
  };

  const { found, earlier } = sortMarks(exported);
  let heading: string | undefined;
  for (const mark of found) {
    const place = markPlace(mark);
    const chapter = place && place.format !== "pdf" ? place.title : undefined;
    if (chapter && chapter !== heading) blocks.push(`## ${chapter}`);
    heading = chapter;
    entry(mark);
  }
  if (earlier.length > 0) blocks.push(`## ${labels.earlier}`);
  for (const mark of earlier) entry(mark);
  return `${blocks.join("\n\n")}\n`;
}
