/**
 * Where a pager scrolled to `x` stands among `count` books that are `step`
 * apart: between `from` and `to`, `share` of the way, and closest to `near`.
 * Runs on the UI thread too.
 */
export function pagerPlace(x: number, step: number, count: number) {
  "worklet";
  const last = Math.max(0, count - 1);
  const at = Math.min(last, Math.max(0, x / step));
  const from = Math.floor(at);
  return {
    from,
    to: Math.min(last, from + 1),
    share: at - from,
    near: Math.round(at),
  };
}

/** The book in the middle of the pager, which a sync must not swap. */
export type Middle = {
  id: string | undefined;
  /** Its place in the row. */
  at: number;
  /** The book that left, which takes its place again if it returns. */
  left?: string;
  /** How often the book changed without a finger. */
  changes: number;
};

/** The same book in the new row, or the next one when it has left. */
export function followBook(middle: Middle, ids: string[]): Middle {
  const { id, at, left, changes } = middle;
  if (left !== undefined && ids.includes(left)) {
    return { id: left, at: ids.indexOf(left), changes: changes + 1 };
  }
  const found = id === undefined ? -1 : ids.indexOf(id);
  if (found >= 0) return found === at ? middle : { ...middle, at: found };
  const next = Math.max(0, Math.min(at, ids.length - 1));
  if (ids[next] === id) return middle;
  return { id: ids[next], at: next, left: id ?? left, changes: changes + 1 };
}

/** The finger or the screen reader moved to another book. */
export const turnTo = (middle: Middle, id: string, at: number): Middle => ({
  id,
  at,
  changes: middle.changes,
});

/** A book just started, which may still have to arrive in the row. */
export const standOn = (middle: Middle, id: string, ids: string[]): Middle => ({
  id,
  at: ids.includes(id) ? ids.indexOf(id) : middle.at,
  changes: middle.changes + 1,
});

/** For this long a press may still be meant for the book that was there. */
export const settleMs = 600;

export const isSettled = (changedAt: number, now: number) =>
  now - changedAt >= settleMs;
