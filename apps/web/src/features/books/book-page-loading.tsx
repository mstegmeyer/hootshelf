import { actionTimes } from "@hootshelf/core";
import type { CSSProperties } from "react";
import { cn } from "../../lib/cn";

/** Unseen for a moment, since most answers are there by then. */
export const lateIn = {
  className: "animate-late-in",
  style: { "--late": `${actionTimes.spinner}ms` } as CSSProperties,
};

const Grey = ({ className }: { className: string }) => (
  <span
    aria-hidden
    className={cn("block bg-chip", lateIn.className, className)}
    style={lateIn.style}
  />
);

/** In the place of a cover that no list has shown yet. */
export const CoverLoading = () => (
  <Grey className="h-[168px] w-[112px] rounded-[2px_5px_5px_2px] md:h-[348px] md:w-[232px] md:rounded-[3px_6px_6px_3px]" />
);

export const TitleLoading = () => (
  <>
    <Grey className="h-[29px] w-3/4 rounded-lg md:h-10" />
    <Grey className="h-[22px] w-1/2 rounded-lg md:h-6" />
  </>
);

/** In the place of the facts, the line below them and the buttons. */
export const FactsLoading = () => (
  <>
    <Grey className="h-(--h-small) w-2/5 rounded-round" />
    <Grey className="h-5 w-3/5 rounded-lg" />
    <Grey className="h-[52px] w-40 rounded-round" />
  </>
);
