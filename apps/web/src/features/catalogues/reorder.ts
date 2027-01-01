import type { Beside } from "../../lib/drag";

/** Puts `moved` before or after a neighbour, returning a new array. */
export function movedBeside<T extends string>(
  order: readonly T[],
  moved: T,
  beside: Beside,
): T[] {
  const isBefore = "before" in beside;
  const neighbour = isBefore ? beside.before : beside.after;
  const rest = order.filter((item) => item !== moved);
  const at = rest.indexOf(neighbour as T);
  if (neighbour === moved || at < 0) return [...order];
  rest.splice(isBefore ? at : at + 1, 0, moved);
  return rest;
}

/** Moves the item at `from` to `to`, returning a new array. */
export function moveItem<T extends string>(
  list: readonly T[],
  from: number,
  to: number,
): T[] {
  const moved = list[from];
  const target = list[to];
  if (moved === undefined || target === undefined) return [...list];
  return movedBeside(
    list,
    moved,
    to > from ? { after: target } : { before: target },
  );
}
