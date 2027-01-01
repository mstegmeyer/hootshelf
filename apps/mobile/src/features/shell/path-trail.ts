// Which page is shown, for what answers later than it was asked.

/** Sheets that close with what is done in them. */
const closing = ["/progress", "/pick-status"];

let shown = "/";
let before = "/";

/** Told by the root layout, with each path that comes into view. */
export function showPath(path: string) {
  if (path === shown) return;
  before = shown;
  shown = path;
}

/** The page a press made now belongs to. */
export const placeOfPress = () => (closing.includes(shown) ? before : shown);

export const isStillAt = (place: string) => shown === place;
