import { type HighlightColour, highlightTints } from "@hootshelf/core";
import { cn } from "../../lib/cn";

/** A highlight's colour in the app's own light or dark set. */
export const tintOf = (colour: HighlightColour) =>
  `light-dark(${highlightTints.light[colour]}, ${highlightTints.dark[colour]})`;

/** A passage on its highlight colour. */
export function Passage({
  colour,
  children,
}: {
  colour: HighlightColour;
  children: string;
}) {
  return (
    <span
      className="rounded-sm box-decoration-clone font-serif"
      style={{ backgroundColor: tintOf(colour) }}
    >
      {children}
    </span>
  );
}

export function Swatch({
  colour,
  className,
}: {
  colour: HighlightColour;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("size-4 shrink-0 rounded border border-control", className)}
      style={{ backgroundColor: tintOf(colour) }}
    />
  );
}
