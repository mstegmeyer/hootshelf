import { pageAt, percentAt } from "@hootshelf/core";

/** The slider counts pages, or whole percent in a book without a page count. */
export function sliderScale(pageCount: number | null) {
  const paged = pageCount !== null && pageCount > 0;
  return {
    paged,
    min: paged ? 1 : 0,
    max: paged ? pageCount : 100,
    /** A page can be less than a screen of text, so a key moves a hundredth of the book. */
    keyStep: paged ? Math.max(1, Math.round(pageCount / 100)) : 1,
    valueAt: (fraction: number) =>
      paged ? pageAt(fraction, pageCount) : percentAt(fraction),
    /** Where the page, or the percent, begins in the book. */
    fractionOf: (value: number) =>
      paged ? (value - 1) / pageCount : value / 100,
  };
}
