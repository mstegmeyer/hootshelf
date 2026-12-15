// The Library's filter counts (`GET /books/facets`) and which of a filter's
// options and filters to show for them.

/** One filter's counts, taken with every other filter applied but its own. */
export type Facet = {
  /** Books with this filter cleared. */
  any: number;
  /** The values that have books, ordered by value. */
  options: { value: string; count: number }[];
};

export const facetOf = (
  any: number,
  counts: Iterable<readonly [value: string, count: number]>,
): Facet => ({
  any,
  options: [...counts]
    .filter(([, count]) => count > 0)
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0)),
});

/**
 * `values`, in the order given, that have books, each with its count. The
 * selected value stays without any, so that it can be seen and cleared.
 */
export function listedOptions<T extends { value: string }>(
  values: readonly T[],
  facet: Facet | undefined,
  selected: string | undefined,
): (T & { count: number })[] {
  const counts = new Map(facet?.options.map((o) => [o.value, o.count]));
  return values.flatMap((option) => {
    const count = counts.get(option.value) ?? 0;
    return count > 0 || option.value === selected ? [{ ...option, count }] : [];
  });
}

/** Whether a filter is worth showing: it is set, or an option would narrow. */
export const offersChoice = (
  facet: Facet | undefined,
  selected: string | undefined,
) =>
  selected !== undefined ||
  Boolean(facet?.options.some((option) => option.count < facet.any));
