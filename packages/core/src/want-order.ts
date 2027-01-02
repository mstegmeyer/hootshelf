/** Where a book is put: right before or right after another one on the list. */
export type Beside = { before: string } | { after: string };

/**
 * A book someone wants to read. `order` is the moment it stands at, the
 * highest first: when it was wanted, until someone moved it.
 */
export type Wanted = { id: string; bookId: string; order: number };

/**
 * The rows to write so that the book stands there; `list` is the whole list in
 * its order. Empty when it stands there already, null when the book or its
 * neighbour is not on the list.
 */
export function placeWanted(
  list: readonly Wanted[],
  bookId: string,
  beside: Beside,
): { id: string; order: number }[] | null {
  const neighbour = "before" in beside ? beside.before : beside.after;
  const moved = list.find((row) => row.bookId === bookId);
  if (!moved || !list.some((row) => row.bookId === neighbour)) return null;
  if (neighbour === bookId) return [];

  const others = list.filter((row) => row !== moved);
  const at =
    others.findIndex((row) => row.bookId === neighbour) +
    ("before" in beside ? 0 : 1);
  if (list[at] === moved) return [];

  const above = others[at - 1];
  const below = others[at];
  if (below) {
    if (!above) return [{ id: moved.id, order: below.order + 1 }];
    const middle = (above.order + below.order) / 2;
    if (above.order > middle && middle > below.order) {
      return [{ id: moved.id, order: middle }];
    }
  }

  // Books wanted in the same moment, or a gap halved too often. Those below
  // make room, never those above: the first would pass a book wanted later.
  const written = [];
  let order = above?.order ?? moved.order;
  for (const row of [moved, ...others.slice(at)]) {
    if (row !== moved && row.order < order) break;
    order -= 1;
    written.push({ id: row.id, order });
  }
  return written;
}
