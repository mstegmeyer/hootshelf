import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

/**
 * The coloured head of a page, in the room's colour. It stays where it is while
 * what follows in a `Sheet` runs over it.
 */
export function Stage({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "on-room @container relative -mx-4 -mt-[max(env(safe-area-inset-top),16px)] min-h-[420px] bg-room px-[18px] pt-[max(env(safe-area-inset-top),22px)] pb-16 text-white max-md:min-h-0 md:tall:sticky md:tall:top-(--sheet-top) md:-mt-8 md:px-10 md:pt-10 lg:-mx-10",
        className,
      )}
      {...props}
    />
  );
}

export function Sheet({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative z-[1] -mx-4 -mt-6 rounded-t-sheet bg-surface px-[18px] pt-8 shadow-[0_-12px_40px_-12px_rgb(0_0_0/.35)] md:px-10 lg:-mx-10",
        className,
      )}
      {...props}
    />
  );
}
