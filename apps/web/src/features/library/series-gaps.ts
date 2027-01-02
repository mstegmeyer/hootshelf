import type { LibraryItem } from "./queries";

export type SeriesEntry =
  { kind: "book"; item: LibraryItem } | { kind: "gap"; position: number };

const maxGaps = 100;

/**
 * Interleaves missing integer volume numbers (`1..max`) into a series's
 * position-sorted books so the library shows which volumes the household does
 * not have. Fractional positions (e.g. `1.5`) stay in order between integers,
 * and unpositioned books stay at the end.
 */
export function withSeriesGaps(items: LibraryItem[]): SeriesEntry[] {
  const positioned = items.filter(
    (item) =>
      item.series?.position !== null && item.series?.position !== undefined,
  );
  const unpositioned = items.filter(
    (item) =>
      item.series?.position === null || item.series?.position === undefined,
  );

  const presentIntegers = new Set<number>();
  let maxInt = 0;
  for (const item of positioned) {
    const pos = item.series?.position ?? 0;
    if (Number.isInteger(pos) && pos >= 1) {
      presentIntegers.add(pos);
      if (pos > maxInt) maxInt = pos;
    } else if (pos > 1) {
      const floor = Math.floor(pos);
      if (floor > maxInt) maxInt = floor;
    }
  }

  if (maxInt === 0 || maxInt - presentIntegers.size > maxGaps) {
    return items.map((item) => ({ kind: "book", item }));
  }

  const missing: number[] = [];
  for (let n = 1; n <= maxInt; n++) {
    if (!presentIntegers.has(n)) missing.push(n);
  }

  const entries: SeriesEntry[] = [];
  let gapIndex = 0;
  for (const item of positioned) {
    const pos = item.series?.position ?? 0;
    while (gapIndex < missing.length && (missing[gapIndex] as number) < pos) {
      entries.push({ kind: "gap", position: missing[gapIndex] as number });
      gapIndex++;
    }
    entries.push({ kind: "book", item });
  }
  while (gapIndex < missing.length) {
    entries.push({ kind: "gap", position: missing[gapIndex] as number });
    gapIndex++;
  }
  for (const item of unpositioned) {
    entries.push({ kind: "book", item });
  }
  return entries;
}

/**
 * What the series's heading says one has: the numbered volumes `of` those up to
 * the last one where the gaps are known, otherwise just the books.
 */
export function seriesTally(
  items: LibraryItem[],
  withGaps: boolean,
): { owned: number; of?: number; read: number } {
  const isRead = (item: LibraryItem) => item.reading?.status === "read";
  const all = { owned: items.length, read: items.filter(isRead).length };
  if (!withGaps) return all;

  const volume = (item: LibraryItem) => item.series?.position ?? 0;
  const numbered = items.filter(
    (item) => Number.isInteger(volume(item)) && volume(item) >= 1,
  );
  const owned = new Set(numbered.map(volume)).size;
  const gaps = withSeriesGaps(items).filter(({ kind }) => kind === "gap");
  const of = owned + gaps.length;
  const last = Math.max(0, ...items.map((item) => Math.floor(volume(item))));
  // Too many missing volumes are not listed, so they are not counted either.
  if (owned === 0 || of !== last) return all;
  return { owned, of, read: new Set(numbered.filter(isRead).map(volume)).size };
}
