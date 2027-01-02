import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

/** A round button to choose with; dark while `pressed`. */
export function Pill({
  pressed,
  className,
  ...props
}: ComponentProps<"button"> & { pressed?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        "flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-round px-3.5 py-1 font-medium text-sm touch:min-h-11 touch:px-4 touch:text-[0.9375rem] forced-colors:border",
        pressed
          ? "bg-ink text-on-ink forced-color-adjust-none forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] forced-colors:[--focus:CanvasText]"
          : "bg-chip text-ink hover:bg-chip-hover",
        className,
      )}
      {...props}
    />
  );
}
