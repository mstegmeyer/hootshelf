import {
  type Facets,
  type FilterKey,
  filterKeys,
  type LibraryFilters,
} from "./search";

/** The filter whose loss brings back the most books, where one alone does. */
export function emptyAdvice(
  filters: LibraryFilters,
  facets: Facets,
): { drop: FilterKey; count: number } | null {
  const [best] = filterKeys
    .filter((key) => filters[key] !== undefined && facets[key].any > 0)
    .map((key) => ({ drop: key, count: facets[key].any }))
    .sort((a, b) => b.count - a.count);
  return best ?? null;
}
