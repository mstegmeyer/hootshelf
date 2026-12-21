import { fold } from "@hootshelf/core";
import type {
  ApplyRowDecision,
  ReadingImportPreview,
  ReadingImportRow,
} from "./reading-queries";

export type RowFilter =
  "all" | "matched" | "looked_up" | "not_found" | "already_imported";

export type RowAction = "match" | "create" | "skip";

/** Category used for filtering rows in the preview table. */
export function rowBucket(
  row: ReadingImportRow,
): "matched" | "looked_up" | "not_found" {
  if (row.match) return "matched";
  if (row.lookupState === "found" && row.candidate) return "looked_up";
  return "not_found";
}

/** Default action for a row when the user has not explicitly overridden it. */
export function defaultAction(row: ReadingImportRow): RowAction {
  if (row.match?.alreadyImported) return "skip";
  if (row.match) return "match";
  return "create";
}

/** Resolves the effective action for a row given user overrides. */
export function resolvedAction(
  row: ReadingImportRow,
  overrides: ReadonlyMap<number, RowAction>,
): RowAction {
  const override = overrides.get(row.index);
  if (override === "match" && !row.match) return defaultAction(row);
  return override ?? defaultAction(row);
}

/** Counts rows per filter tab. */
export function filterCounts(rows: readonly ReadingImportRow[]) {
  let matched = 0;
  let lookedUp = 0;
  let notFound = 0;
  let alreadyImported = 0;
  for (const row of rows) {
    const bucket = rowBucket(row);
    if (bucket === "matched") matched += 1;
    else if (bucket === "looked_up") lookedUp += 1;
    else notFound += 1;
    if (row.match?.alreadyImported) alreadyImported += 1;
  }
  return {
    all: rows.length,
    matched,
    lookedUp,
    notFound,
    alreadyImported,
  };
}

/** Filters rows according to the selected filter pill. */
export function filterRows(
  rows: readonly ReadingImportRow[],
  filter: RowFilter,
): ReadingImportRow[] {
  if (filter === "all") return [...rows];
  if (filter === "already_imported") {
    return rows.filter((row) => row.match?.alreadyImported);
  }
  return rows.filter((row) => rowBucket(row) === filter);
}

/** Merges a lookup batch response into an existing preview without mutating it. */
export function mergeLookupBatch(
  preview: ReadingImportPreview,
  updatedRows: readonly ReadingImportRow[],
  pendingLookups: number,
): ReadingImportPreview {
  if (updatedRows.length === 0) {
    return { ...preview, pendingLookups };
  }
  const byIndex = new Map(updatedRows.map((row) => [row.index, row]));
  return {
    ...preview,
    pendingLookups,
    rows: preview.rows.map((row) => byIndex.get(row.index) ?? row),
  };
}

/** Builds the apply request body for all rows. */
export function buildApplyDecisions(
  rows: readonly ReadingImportRow[],
  overrides: ReadonlyMap<number, RowAction>,
): ApplyRowDecision[] {
  return rows.map((row) => {
    const action = resolvedAction(row, overrides);
    if (action === "match" && row.match) {
      return { index: row.index, action: "match", bookId: row.match.bookId };
    }
    if (action === "create") {
      return { index: row.index, action: "create" };
    }
    return { index: row.index, action: "skip" };
  });
}

/** Number of rows that will actually be imported (not skipped). */
export function selectedImportCount(
  rows: readonly ReadingImportRow[],
  overrides: ReadonlyMap<number, RowAction>,
): number {
  let count = 0;
  for (const row of rows) {
    if (resolvedAction(row, overrides) !== "skip") count += 1;
  }
  return count;
}

/**
 * Rows that repeat an earlier row of the file (a shared ISBN, or the same
 * title and first author), keyed by row index with the earlier row's line.
 */
export function repeatedRows(
  rows: readonly ReadingImportRow[],
): Map<number, number> {
  const firstLineByKey = new Map<string, number>();
  const repeats = new Map<number, number>();
  for (const row of rows) {
    const keys = [
      ...row.isbns.map((isbn) => `isbn:${isbn}`),
      `title:${fold(row.title.trim())}|${fold(row.authors[0] ?? "")}`,
    ];
    const earlier = keys
      .map((key) => firstLineByKey.get(key))
      .find((line) => line !== undefined);
    if (earlier !== undefined) repeats.set(row.index, earlier);
    for (const key of keys) {
      if (!firstLineByKey.has(key)) firstLineByKey.set(key, row.line);
    }
  }
  return repeats;
}

/** Number of rows with a cell that had text but could not be read. */
export function unreadableCount(rows: readonly ReadingImportRow[]): number {
  return rows.filter((row) => row.unreadable.length > 0).length;
}
