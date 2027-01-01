// What dragging a row of a list means, without the view: reorder-list.tsx
// draws it.

import type { Beside } from "@hootshelf/core";

export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const others = list.filter((_, index) => index !== from);
  return [
    ...others.slice(0, to),
    ...list.slice(from, from + 1),
    ...others.slice(to),
  ];
}

/** The neighbour that says where a row went, or null when it stays. */
export function besideOf(
  ids: readonly string[],
  from: number,
  to: number,
): Beside | null {
  const passed = ids[to];
  if (from === to || passed === undefined) return null;
  return to < from ? { before: passed } : { after: passed };
}

/** What a row's menu offers. */
export type Move = "earlier" | "later" | "toTop";

/**
 * The place to which a move takes the row that stands at `from`; null when it
 * is there already or `from` is no place.
 */
export function targetOf(
  move: Move,
  from: number,
  count: number,
): number | null {
  const to = { earlier: from - 1, later: from + 1, toTop: 0 }[move];
  return from < 0 || to === from || to < 0 || to >= count ? null : to;
}

/** The place a row lifted at `from` is over once it has gone `dy` down. */
export function dropIndex(
  from: number,
  dy: number,
  rowHeight: number,
  count: number,
): number {
  const over = from + Math.round(dy / rowHeight);
  return Math.max(0, Math.min(over, count - 1));
}

const edge = 60;
const fastest = 900;

/**
 * How fast the page goes along, in points per second, with a finger at `y` of
 * the `height` that is visible: up is negative, and faster nearer the edge.
 */
export function edgeSpeed(y: number, height: number): number {
  const into = (depth: number) =>
    Math.max(0, Math.min(depth / edge, 1)) * fastest;
  const down = into(y - (height - edge));
  return down > 0 ? down : 0 - into(edge - y);
}

/** A finger on a row. Places are on the page as it shows, lengths in points. */
export type Drag = {
  /** The list as it was when the row was lifted, and the row's place in it. */
  ids: readonly string[];
  from: number;
  /** Where the finger landed, and how far down it has gone since. */
  start: number;
  dy: number;
  /** Where the list began, and how far the page has gone along since. */
  listTop: number;
  scrolled: number;
};

const still = (ids: readonly string[], present: readonly string[]) => {
  const there = new Set(present);
  return ids.filter((id) => there.has(id));
};

/**
 * Where the held row is: its top, which stays within the list, and the place
 * in the list it would take.
 */
export function heldAt(
  { ids, from, dy, listTop, scrolled }: Drag,
  present: readonly string[],
  rowHeight: number,
): { top: number; at: number } {
  const count = still(ids, present).length;
  const way = dy + scrolled;
  const inList = Math.min(from * rowHeight + way, (count - 1) * rowHeight);
  return {
    top: listTop - scrolled + Math.max(0, inList),
    at: dropIndex(from, way, rowHeight, count),
  };
}

/** A finger that has moved less does not say yet which way it goes. */
const slop = 7;

/**
 * How far the page goes along within `ms`, no further than to the end of the
 * list. A row taken up beside an edge stays until the finger goes towards it.
 */
export function edgeStep(
  { ids, start, dy, listTop, scrolled }: Drag,
  page: { top: number; bottom: number },
  rowHeight: number,
  ms: number,
): number {
  const speed = edgeSpeed(start + dy - page.top, page.bottom - page.top);
  if (Math.abs(dy) < slop || speed * dy <= 0) return 0;
  const step = (speed * ms) / 1000;
  const top = listTop - scrolled;
  const bottom = top + ids.length * rowHeight;
  return step > 0
    ? Math.min(step, Math.max(0, bottom - page.bottom))
    : Math.max(step, Math.min(0, top - page.top));
}

/** How far the page scrolls to show all of a row, 0 when it does already. */
export function intoView(
  row: { top: number; bottom: number },
  page: { top: number; bottom: number },
): number {
  if (row.top < page.top) return row.top - page.top;
  return Math.max(0, row.bottom - page.bottom);
}

/** A held row and the place it is over, in the list it was lifted from. */
export type Held = { ids: readonly string[]; id: string; at: number };

/**
 * The order on screen while a row is held: the one it was lifted from, so that
 * one arriving meanwhile waits for the drop, without the rows that have gone.
 * Null when the held row itself has gone.
 */
export function orderHeld(
  { ids, id, at }: Held,
  present: readonly string[],
): string[] | null {
  const left = still(ids, present);
  const from = left.indexOf(id);
  return from < 0 ? null : moved(left, from, at);
}

/** What the drop does, beside a row that is still there. */
export function dropBeside(
  { ids, id, at }: Held,
  present: readonly string[],
): Beside | null {
  const left = still(ids, present);
  const from = left.indexOf(id);
  return from < 0 ? null : besideOf(left, from, Math.min(at, left.length - 1));
}

/**
 * The first and the last row to draw: what is visible and half a screen more
 * on each side. In steps of half a screen, so that little scrolling changes
 * nothing.
 */
export function rowsInView({
  top,
  height,
  rowHeight,
  count,
}: {
  /** Where the list begins, seen from the top of the `height` that is visible. */
  top: number;
  height: number;
  rowHeight: number;
  count: number;
}): { first: number; last: number } {
  const step = Math.max(1, Math.ceil(height / rowHeight / 2));
  const above = Math.max(0, Math.min(-top / rowHeight, count - 1));
  const steps = Math.floor(above / step);
  return {
    first: Math.max(0, (steps - 1) * step),
    last: Math.min(count - 1, (steps + 4) * step),
  };
}
