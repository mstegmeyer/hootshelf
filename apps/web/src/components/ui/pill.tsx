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
        "flex h-11 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-4 font-medium text-[15px] md:h-9 md:px-3.5 md:text-sm",
        pressed
          ? "border-ink bg-ink text-on-ink"
          : "border-control bg-surface text-ink hover:bg-ground",
        className,
      )}
      {...props}
    />
  );
}
