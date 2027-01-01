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
    className={cn("block bg-segment", lateIn.className, className)}
    style={lateIn.style}
  />
);

/** In the place of a cover that no list has shown yet. */
export const CoverLoading = () => (
  <Grey className="h-[162px] w-[108px] rounded-[2px_5px_5px_2px] md:h-[270px] md:w-[180px] md:rounded-[3px_6px_6px_3px]" />
);

export const TitleLoading = () => (
  <>
    <Grey className="h-[29px] w-3/4 rounded-lg md:h-10" />
    <Grey className="h-[22px] w-1/2 rounded-lg md:h-6" />
  </>
);

/** In the place of the facts and the buttons beside the cover. */
export const FactsLoading = () => (
  <>
    <Grey className="h-5 w-2/5 rounded-lg" />
    <Grey className="mt-2 hidden h-[42px] w-28 rounded-round md:block" />
  </>
);

/** In the place of the sections below. */
export const SectionsLoading = () => (
  <Grey className="h-32 rounded-xl xl:col-start-1" />
);
