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
 * The reader's decoration groups for the highlights: their fills, and the
 * underlines of the noted ones in a group of their own, which lies on top also
 * after a fill was drawn again. Sent also when empty, as `hitMarks` is.
 */
export function highlightDecorations(
  marks: readonly Marked[],
  { tints, ink }: { tints: Record<HighlightColour, string>; ink: string },
) {
  const drawn = marks.flatMap((mark) =>
    mark.kind === "highlight" && mark.found && mark.colour
      ? [{ ...mark, colour: mark.colour, place: JSON.parse(mark.locator) }]
      : [],
  );
  return [
    {
      name: "highlights",
      decorations: drawn.map(({ id, place, colour }) => ({
        id,
        locator: place,
        style: { type: "highlight", tint: tints[colour] },
      })),
    },
    {
      name: "highlight-notes",
      decorations: drawn
        .filter((mark) => mark.note)
        .map(({ id, place }) => ({
          id: `${id}${noteSuffix}`,
          locator: place,
          style: { type: "underline", tint: ink },
        })),
    },
  ];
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
