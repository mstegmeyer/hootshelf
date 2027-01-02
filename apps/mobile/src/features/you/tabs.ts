export const youTabs = [
  "you",
  "listening",
  "phone",
  "household",
  "genres",
  "about",
] as const;

export type YouTab = (typeof youTabs)[number];

/** The tab that a route's parameter names, or the first one. */
export const parseYouTab = (param: unknown): YouTab =>
  youTabs.find((tab) => tab === param) ?? "you";

/**
 * How wide the longest word of all tabs is at the ordinary text size, in any
 * language: "Huishouden", with 81 points on iOS and a little more on Android.
 */
const widestWord = 86;

/** The padding around the tabs, the gap between two, and the room in each. */
export const tabGrid = { padding: 5, gap: 2, inner: 2 } as const;

function wordRoom(width: number, columns: number) {
  const { padding, gap, inner } = tabGrid;
  return (width - 2 * padding - (columns - 1) * gap) / columns - 2 * inner;
}

/**
 * How the tabs stand in this width: three in a row while their longest word
 * fits, then two. `largestText` is the text size at which that word would be
 * cut, where the tabs' words stop growing.
 */
export function tabFit(
  width: number,
  fontScale: number,
): { columns: 2 | 3; largestText: number } {
  const columns = widestWord * fontScale <= wordRoom(width, 3) ? 3 : 2;
  return { columns, largestText: wordRoom(width, columns) / widestWord };
}
