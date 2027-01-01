export type Kept<T> = { item: T; gone: boolean };

/** `now` with what has left since `before` at its old place, marked as gone. */
export function keepPlaces<T>(
  before: Kept<T>[],
  now: T[],
  keyOf: (item: T) => string,
): Kept<T>[] {
  const result = now.map((item) => ({ item, gone: false }));
  const present = new Set(now.map(keyOf));
  let next = 0;
  for (const { item } of before) {
    const key = keyOf(item);
    if (present.has(key)) {
      next = result.findIndex((kept) => keyOf(kept.item) === key) + 1;
    } else {
      result.splice(next++, 0, { item, gone: true });
    }
  }
  return result;
}

/** `rows` without those that are not `known`; all of them without `known`. */
export function drawnRows<T>(
  rows: T[],
  known: Set<string> | null,
  keyOf: (item: T) => string,
) {
  return known ? rows.filter((row) => known.has(keyOf(row))) : rows;
}
