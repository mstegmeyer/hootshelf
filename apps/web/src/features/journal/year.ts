import { type ReadFormat, readFormats } from "@hootshelf/core";

/** How a book was read; `unknown` where nobody said so. */
export const kinds = [...readFormats, "unknown"] as const;
export type Kind = (typeof kinds)[number];

export const kindOf = ({ format }: { format: ReadFormat | null }): Kind =>
  format ?? "unknown";

/** The reads of a year in twelve months, each from its first day to its last. */
export function readsByMonth<Read extends { endedOn: string }>(
  reads: readonly Read[],
): { month: number; reads: Read[] }[] {
  const inOrder = reads.toSorted((a, b) => a.endedOn.localeCompare(b.endedOn));
  return Array.from({ length: 12 }, (_, at) => ({
    month: at + 1,
    reads: inOrder.filter(
      ({ endedOn }) => Number(endedOn.slice(5, 7)) - 1 === at,
    ),
  }));
}

/**
 * What the Journal says about a year. The books are those of `reads`; pages and
 * time are the server's, which also counts books that are not finished.
 */
export function yearFigures(
  reads: readonly { format: ReadFormat | null }[],
  statistics: {
    pagesRead: number;
    timeListened: number;
    pagesPerMonth: number[];
  },
) {
  const byKind: Record<Kind, number> = {
    print: 0,
    ebook: 0,
    audiobook: 0,
    unknown: 0,
  };
  for (const read of reads) byKind[kindOf(read)] += 1;
  const { pagesRead: pages, timeListened: time, pagesPerMonth } = statistics;
  const most = Math.max(...pagesPerMonth);
  const bestMonth = most > 0 ? pagesPerMonth.indexOf(most) + 1 : null;
  return { byKind, pages, time, bestMonth };
}

/**
 * Milliseconds listened as the page says them: half hours, or minutes for less
 * than one. Null where that leaves nothing.
 */
export function listenedAmount(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (minutes === 0) return null;
  return minutes < 30
    ? { unit: "minutes" as const, value: minutes }
    : { unit: "hours" as const, value: Math.round(minutes / 30) / 2 };
}

const sideBySide = 5;

/** The years beside the title, and the `earlier` ones, latest first, for a menu. */
export function yearsToChoose(
  withReads: readonly number[],
  running: number,
  chosen: number,
) {
  const years = [...new Set([...withReads, running, chosen])].sort(
    (a, b) => a - b,
  );
  if (years.length <= sideBySide) return { earlier: [], last: years };
  const last = years.splice(1 - sideBySide);
  return { earlier: years.reverse(), last };
}
