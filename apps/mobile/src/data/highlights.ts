// Highlights in the phone's EPUB reader: what is drawn, and where a tap on one
// turns the page instead.

import type { HighlightColour } from "@hootshelf/core";

type Marked = {
  id: string;
  kind: string;
  format: string;
  found: boolean;
  colour: HighlightColour | null;
  note: string | null;
  locator: string;
};

const noteSuffix = ":note";

/** The mark a decoration belongs to. */
export const highlightIdOf = (decorationId: string) =>
  decorationId.endsWith(noteSuffix)
    ? decorationId.slice(0, -noteSuffix.length)
    : decorationId;

/**
 * The reader's decoration group for the highlights; a noted one is underlined
 * too. Sent also when empty, as `hitMarks` is.
 */
export function highlightDecorations(
  marks: readonly Marked[],
  { tints, ink }: { tints: Record<HighlightColour, string>; ink: string },
) {
  const decorations = marks.flatMap((mark) => {
    if (mark.kind !== "highlight" || !mark.found || !mark.colour) return [];
    const locator = JSON.parse(mark.locator);
    const fill = {
      id: mark.id,
      locator,
      style: { type: "highlight", tint: tints[mark.colour] },
    };
    return mark.note
      ? [
          fill,
          {
            id: `${mark.id}${noteSuffix}`,
            locator,
            style: { type: "underline", tint: ink },
          },
        ]
      : [fill];
  });
  return [{ name: "highlights", decorations }];
}

/** The page-turning edge `x` lies in, as Readium's own adapter has it. */
export function edgeAt(x: number, width: number): "left" | "right" | null {
  const edge = Math.max(80, width * 0.3);
  return x <= edge ? "left" : x >= width - edge ? "right" : null;
}

/** `share` of one `#rrggbb` colour over another. */
export function blend(colour: string, over: string, share: number) {
  const channel = (hex: string, at: number) =>
    Number.parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(colour, at) * share + channel(over, at) * (1 - share))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
