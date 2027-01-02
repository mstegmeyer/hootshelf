import { type Facets, filterKeys, type LibraryFilters } from "./search";

/** Whether `to` only takes books away from the list of `from`. */
export const narrows = (from: LibraryFilters, to: LibraryFilters) =>
  from.sort === to.sort &&
  ([...filterKeys, "q"] as const).every(
    (key) => from[key] === undefined || from[key] === to[key],
  );

/**
 * Which of the books in sight are not among those that fit, and whether this
 * is known of all of them: of a long answer only the first part may be there.
 */
export function leftOut(
  inSight: string[],
  fitting: { ids: string[]; isWhole: boolean; inOrder?: boolean },
) {
  const { ids, isWhole, inOrder } = fitting;
  const last = inSight.indexOf(ids.at(-1) ?? "");
  // A part that ends with a book out of sight goes further than the sight.
  const seen = isWhole || last < 0 ? inSight.length : last + 1;
  const known = isWhole || inOrder ? inSight.slice(0, seen) : [];
  const fits = new Set(ids);
  return {
    out: new Set(known.filter((id) => !fits.has(id))),
    isKnown: known.length === inSight.length,
  };
}

/** How many books the filters leave, as the counts of their values have it. */
export function fittingCount(filters: LibraryFilters, facets: Facets) {
  const key = filterKeys.find((key) => filters[key] !== undefined);
  if (!key) return facets.location.any;
  const chosen = facets[key].options.find(
    (option) => option.value === filters[key],
  );
  return chosen?.count ?? 0;
}
