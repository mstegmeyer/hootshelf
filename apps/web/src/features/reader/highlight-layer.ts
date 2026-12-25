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
  /** The frame around a search hit. */
  accent: string;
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

/** A search hit: a frame, so it cannot be taken for a highlight's fill. */
function hitPainter(chosen: boolean, { accent }: HighlightPaint) {
  return (rects: Rects) => {
    const group = svg("g") as SVGGElement;
    for (const { left, top, width, height } of rects) {
      const box = svg("rect");
      box.setAttribute("x", String(left - 1));
      box.setAttribute("y", String(top - 1));
      box.setAttribute("width", String(width + 2));
      box.setAttribute("height", String(height + 2));
      box.setAttribute("rx", "3");
      box.setAttribute("stroke", accent);
      box.setAttribute("stroke-width", chosen ? "2.5" : "1");
      box.setAttribute("fill", chosen ? accent : "none");
      box.setAttribute("fill-opacity", "0.25");
      group.append(box);
    }
    return group;
  };
}

export type ShownHit = { from: number; to: number; chosen: boolean };

const drawn = new WeakMap<Overlayer, string[]>();

/** Draws the chapter's search hits and highlights anew, where their text is. */
export function drawHighlights(
  doc: Document,
  overlayer: Overlayer,
  highlights: readonly ShownHighlight[],
  paint: HighlightPaint,
  hits: readonly ShownHit[] = [],
) {
  for (const key of drawn.get(overlayer) ?? []) overlayer.remove(key);
  const text = doc.body.textContent ?? "";
  // Before the highlights, which a tap then still finds first.
  const hitKeys = hits.flatMap((hit) => {
    const range = rangeAt(doc, hit.from, hit.to);
    if (!range) return [];
    const key = `search:${hit.from}`;
    overlayer.add(key, range, hitPainter(hit.chosen, paint));
    return [key];
  });
  const keys = highlights.flatMap((highlight) => {
    const at = findQuote(text, highlight.quote);
    const range = at && rangeAt(doc, at.start, at.end);
    if (!range) return [];
    const key = keyPrefix + highlight.id;
    overlayer.add(key, range, painter(highlight, paint));
    return [key];
  });
  drawn.set(overlayer, [...hitKeys, ...keys]);
}
