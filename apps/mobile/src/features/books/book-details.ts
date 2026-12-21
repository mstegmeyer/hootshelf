// The rows of a book's details list. A value the book does not have is left
// out of the list entirely, rather than shown as "None" or a dash.

/** The ISBN row's value, or null when the book has no ISBN. */
export function isbnText(isbns: readonly string[]): string | null {
  return isbns.length > 0 ? isbns.join(" · ") : null;
}

/** Keeps only the rows that have a value to show. */
export function shownRows<Label extends string>(
  rows: ReadonlyArray<readonly [Label, string | null]>,
): Array<readonly [Label, string]> {
  return rows.flatMap(([label, value]) =>
    value === null ? [] : [[label, value] as const],
  );
}
