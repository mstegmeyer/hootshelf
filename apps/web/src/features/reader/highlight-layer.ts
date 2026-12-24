import { findQuote, type HighlightColour, type Quote } from "@hootshelf/core";
import { rangeAt } from "./text-range";

export type ShownHighlight = {
  id: string;
  href: string;
  quote: Quote;
  colour: HighlightColour;
  noted: boolean;
};

export type HighlightPaint = {
  tints: Record<HighlightColour, string>;
  /** The line under a highlight with a note. */
  ink: string;
  /** The page's own colour, which the blending has to make up for. */
  paper: string;
  dark: boolean;
};

type Rects = Iterable<DOMRect>;

/** foliate-js's layer of drawings over one chapter. */
export type Overlayer = {
  add(key: string, range: Range, draw: (rects: Rects) => SVGElement): void;
  remove(key: string): void;
  hitTest(point: { x: number; y: number }): [string?, Range?];
};

const keyPrefix = "highlight:";

export const highlightOf = (key: string | undefined) =>
  key?.startsWith(keyPrefix) ? key.slice(keyPrefix.length) : null;

const svg = (tag: string) =>
  document.createElementNS("http://www.w3.org/2000/svg", tag);

/**
 * What to fill with, so that blended with the paper the tint itself is seen:
 * multiplied onto a light one, screened onto a dark one.
 */
export function fillFor(tint: string, paper: string, dark: boolean) {
  const channel = (hex: string, at: number) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return dark ? 1 - value : value;
  };
  return `#${[1, 3, 5]
    .map((at) => {
      const share = Math.min(1, channel(tint, at) / channel(paper, at));
      return Math.round((dark ? 1 - share : share) * 255)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;
}

function painter({ colour, noted }: ShownHighlight, paint: HighlightPaint) {
  const tint = fillFor(paint.tints[colour], paint.paper, paint.dark);
  return (rects: Rects) => {
    const group = svg("g") as SVGGElement;
    // The layer lies on the text: the tint colours the paper and leaves the ink.
    group.style.mixBlendMode = paint.dark ? "screen" : "multiply";
    for (const { left, top, width, height, bottom } of rects) {
      const boxes = [[top, height, tint] as const];
      if (noted) boxes.push([bottom - 2, 2, paint.ink]);
      for (const [y, tall, fill] of boxes) {
        const box = svg("rect");
        box.setAttribute("x", String(left));
        box.setAttribute("y", String(y));
        box.setAttribute("width", String(width));
        box.setAttribute("height", String(tall));
        box.setAttribute("fill", fill);
        group.append(box);
      }
    }
    return group;
  };
}

const drawn = new WeakMap<Overlayer, string[]>();

/** Draws the chapter's highlights anew, where their text is. */
export function drawHighlights(
  doc: Document,
  overlayer: Overlayer,
  highlights: readonly ShownHighlight[],
  paint: HighlightPaint,
) {
  for (const key of drawn.get(overlayer) ?? []) overlayer.remove(key);
  const text = doc.body.textContent ?? "";
  const keys = highlights.flatMap((highlight) => {
    const at = findQuote(text, highlight.quote);
    const range = at && rangeAt(doc, at.start, at.end);
    if (!range) return [];
    const key = keyPrefix + highlight.id;
    overlayer.add(key, range, painter(highlight, paint));
    return [key];
  });
  drawn.set(overlayer, keys);
}
