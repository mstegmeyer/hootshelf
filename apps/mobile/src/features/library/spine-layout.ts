/** The air between two spines. */
export const spineGap = 1.5;

export type SpineLayout = { length: number; offset: number; index: number };

/** Where every spine of a row stands, as a list needs it that scrolls sideways. */
export function spineLayouts(
  widths: readonly number[],
  margin: number,
): SpineLayout[] {
  let offset = margin;
  return widths.map((width, index) => {
    const length = width + spineGap;
    const layout = { length, offset, index };
    offset += length;
    return layout;
  });
}
