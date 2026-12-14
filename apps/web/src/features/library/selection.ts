/** The books chosen in the library's selection mode, by id. */
export type Selection = ReadonlySet<string>;

/** The selection with `id` added, or taken out when it was in. */
export function toggled(selection: Selection, id: string): Selection {
  const next = new Set(selection);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** The selection with every one of `ids` in it. */
export function withAll(selection: Selection, ids: string[]): Selection {
  return new Set([...selection, ...ids]);
}

/**
 * The selected books among those shown, in the order shown: a book that a
 * change or a refetch took out of the list is no longer acted on.
 */
export function selectedShown(selection: Selection, shownIds: string[]) {
  return shownIds.filter((id) => selection.has(id));
}

/** What a move did, in books: how many moved and how many stayed as they were. */
export function moveOutcome(bookIds: string[], result: { skipped: string[] }) {
  const skipped = new Set(result.skipped);
  return {
    moved: bookIds.filter((id) => !skipped.has(id)).length,
    skipped: skipped.size,
  };
}
