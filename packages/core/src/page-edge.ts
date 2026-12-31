/** A book's length, and the smallest step in it: a page, or a minute in ms. */
type Edge = { total: number; grain?: number };

const stepsOfKey = new Map([
  ["ArrowRight", 1],
  ["ArrowUp", 1],
  ["ArrowLeft", -1],
  ["ArrowDown", -1],
  ["PageUp", 10],
  ["PageDown", -10],
  ["Home", -Infinity],
  ["End", Infinity],
]);

/**
 * Keeps a move within the book and one step short of its end, since only the
 * button or the last page typed finishes it. A move ahead never leads back,
 * which it otherwise would from a place in the last step.
 */
function reach(
  from: number,
  to: number,
  isAhead: boolean,
  { total, grain = 1 }: Edge,
): number {
  const last = Math.max(0, total - grain);
  const place = Math.min(Math.max(to, 0), last);
  return isAhead ? Math.max(place, from) : Math.min(place, from);
}

/**
 * The place after dragging the edge of the page. It stops at whole steps, but
 * at the far end one step before the end of the book, which for an audiobook
 * is seldom a whole minute. `moved` is the way as a share of the bar's width.
 */
export function dragged(from: number, moved: number, edge: Edge): number {
  if (moved === 0) return from;
  const { total, grain = 1 } = edge;
  const to = Math.round((from + moved * total) / grain) * grain;
  return reach(from, to, moved > 0, edge);
}

/** The place after a key on the edge of the page; null if the key means nothing. */
export function stepped(from: number, key: string, edge: Edge): number | null {
  const steps = stepsOfKey.get(key);
  if (steps === undefined) return null;
  return reach(from, from + steps * (edge.grain ?? 1), steps > 0, edge);
}
