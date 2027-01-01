import { fold } from "@hootshelf/core";
import type { Group } from "./groups";
import type {
  ApplyRowDecision,
  ReadingImportPreview,
  ReadingImportRow,
} from "./reading-queries";

/** "new": not the library's book that the row matched, as the person said. */
export type RowAction = "match" | "create" | "new" | "skip";

/** Where a row stands against the library and the catalogues. */
export function rowBucket(
  row: ReadingImportRow,
): "matched" | "looked_up" | "not_found" {
  if (row.match) return "matched";
  if (row.lookupState === "found" && row.candidate) return "looked_up";
  return "not_found";
}

/** Default action for a row when the user has not explicitly overridden it. */
export function defaultAction(
  row: ReadingImportRow,
): ApplyRowDecision["action"] {
  if (row.match?.alreadyImported) return "skip";
  if (row.match) return "match";
  return "create";
}

/**
 * What a row goes as. An answer given before the row's match was found does
 * not hold against it.
 */
export function resolvedAction(
  row: ReadingImportRow,
  overrides: ReadonlyMap<number, RowAction>,
): ApplyRowDecision["action"] {
  const override = overrides.get(row.index);
  if (override === "skip") return override;
  return override === "new" ? "create" : defaultAction(row);
}

/** Per row, the line of the first row of the file that is the same book. */
function firstLines(rows: readonly ReadingImportRow[]): Map<number, number> {
  const repeats = repeatedRows(rows);
  const byLine = new Map<number, number>();
  const byIndex = new Map<number, number>();
  for (const row of rows) {
    const earlier = repeats.get(row.index);
    const first =
      earlier === undefined ? row.line : (byLine.get(earlier) ?? earlier);
    byLine.set(row.line, first);
    byIndex.set(row.index, first);
  }
  return byIndex;
}

/**
 * The books that stand several times in the file, as far as their reads are not
 * in the history, and none of them was decided about.
 */
export function openClusters(
  rows: readonly ReadingImportRow[],
  overrides: ReadonlyMap<number, RowAction>,
): ReadingImportRow[][] {
  const first = firstLines(rows);
  const clusters = new Map<number, ReadingImportRow[]>();
  for (const row of rows) {
    if (row.match?.alreadyImported) continue;
    const line = first.get(row.index) as number;
    const cluster = clusters.get(line);
    if (cluster) cluster.push(row);
    else clusters.set(line, [row]);
  }
  return [...clusters.values()].filter(
    (cluster) =>
      cluster.length > 1 && !cluster.some((row) => overrides.has(row.index)),
  );
}

export const openRepeats = (
  rows: readonly ReadingImportRow[],
  overrides: ReadonlyMap<number, RowAction>,
): ReadonlySet<number> =>
  new Set(openClusters(rows, overrides).flatMap((c) => c.map((r) => r.index)));

/** Which group of the import a row stands in. */
export function readingGroupOf(
  row: ReadingImportRow,
  overrides: ReadonlyMap<number, RowAction>,
  twice?: ReadonlySet<number>,
): Group {
  if (twice?.has(row.index)) return "decision";
  const override = overrides.get(row.index);
  const isKnown = override !== "skip" && override !== "new";
  if (row.match?.alreadyImported && isKnown) return "here";
  if (override) return "ready";
  if (!row.match && row.lookupState === "not_found") return "decision";
  return "ready";
}

/** Takes in without details every row that no catalogue knows and waits. */
export function addAllWithoutDetails(
  rows: readonly ReadingImportRow[],
  overrides: ReadonlyMap<number, RowAction>,
): Map<number, RowAction> {
  const twice = openRepeats(rows, overrides);
  const next = new Map(overrides);
  for (const row of rows) {
    if (twice.has(row.index)) continue;
    if (readingGroupOf(row, overrides) === "decision") {
      next.set(row.index, "create");
    }
  }
  return next;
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

/** Builds the apply request body; what waits for a decision is not brought in. */
export function buildApplyDecisions(
  rows: readonly ReadingImportRow[],
  overrides: ReadonlyMap<number, RowAction>,
): ApplyRowDecision[] {
  const twice = openRepeats(rows, overrides);
  return rows.map((row) => {
    const action =
      readingGroupOf(row, overrides, twice) === "decision"
        ? "skip"
        : resolvedAction(row, overrides);
    if (action === "match" && row.match) {
      return { index: row.index, action: "match", bookId: row.match.bookId };
    }
    if (overrides.get(row.index) === "new" && action === "create") {
      return { index: row.index, action, isNew: true };
    }
    return { index: row.index, action: action === "create" ? action : "skip" };
  });
}

/** How many reads arrive: the server takes a book's read of one day once. */
export function readingImportCount(
  rows: readonly ReadingImportRow[],
  overrides: ReadonlyMap<number, RowAction>,
): number {
  const first = firstLines(rows);
  const reads = new Set<string>();
  buildApplyDecisions(rows, overrides).forEach((decision, at) => {
    const row = rows[at] as ReadingImportRow;
    if (decision.action === "skip") return;
    const book = decision.bookId ?? `line ${first.get(row.index)}`;
    reads.add(`${book}|${row.status}|${row.endedOn}`);
  });
  return reads.size;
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
