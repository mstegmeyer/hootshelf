import { bookThickness, type ReadFormat, readFormats } from "@hootshelf/core";

/** Under this a book is hard to see, as long as its month has the room. */
const leastSize = 16;
/** Three points each is the least that still looks like a book. */
const thinnest = 3;
/** The height from which a spine has room for the icon of its kind. */
const iconFrom = 24;

type ShelfRead = {
  endedOn: string | null;
  format: ReadFormat | null;
  book: { pageCount: number | null; duration: number | null };
};

/** A book on the shelf: its height, and that of the books below it. */
export type YearSpine<T> = {
  read: T;
  size: number;
  bottom: number;
  /** Whether it has room for the icon of its kind, and a kind with one. */
  icon: boolean;
};

/** What was finished in a month, counted from 0, in the order of the days. */
export const readsOfMonth = <T extends ShelfRead>(reads: T[], month: number) =>
  reads
    .filter((read) => Number(read.endedOn?.slice(5, 7)) - 1 === month)
    .sort((a, b) => (a.endedOn ?? "").localeCompare(b.endedOn ?? ""));

/**
 * The finished reads of a year as twelve stacks, the first of each month at the
 * bottom. The fullest month is as high as the shelf and the others are measured
 * by it. A month with more books than can be told apart shows as many as can.
 */
export function yearShelf<T extends ShelfRead>(reads: T[], height: number) {
  const months = Array.from({ length: 12 }, (_, month) =>
    readsOfMonth(reads, month),
  );
  const thicknessOf = ({ format, book }: T) =>
    bookThickness({ format, ...book });
  const fullest = Math.max(
    ...months.map((month) =>
      month.reduce((sum, read) => sum + thicknessOf(read), 0),
    ),
  );

  return months.map((month, index) => {
    const shown = month.slice(-Math.floor(height / thinnest));
    const least = Math.min(leastSize, height / shown.length);
    const extras = shown.map((read) =>
      Math.max(0, (thicknessOf(read) / fullest) * height - least),
    );
    const extra = extras.reduce((sum, n) => sum + n, 0);
    // What the thin books got more than their share goes off the thick ones.
    const share =
      extra > 0 ? Math.min(1, (height - least * shown.length) / extra) : 0;
    const spines: YearSpine<T>[] = [];
    let bottom = 0;
    for (const [i, read] of shown.entries()) {
      const size = least + (extras[i] ?? 0) * share;
      const icon =
        size >= iconFrom &&
        (read.format === "ebook" || read.format === "audiobook");
      spines.push({ read, size, bottom, icon });
      bottom += size;
    }
    return { month: index, spines };
  });
}

export type ReadKind = ReadFormat | "none";

export const kindOf = (read: { format: ReadFormat | null }): ReadKind =>
  read.format ?? "none";

/**
 * The kinds of book that were read, with their numbers, to choose from. Reads
 * whose format nobody entered are a kind of their own, so that the numbers add
 * up. Empty where there is nothing to choose between.
 */
export function readKinds(reads: { format: ReadFormat | null }[]) {
  const kinds = [...readFormats, "none" as const]
    .map((kind: ReadKind) => ({
      kind,
      count: reads.filter((read) => kindOf(read) === kind).length,
    }))
    .filter(({ count }) => count > 0);
  return kinds.length > 1 ? kinds : [];
}

/** Between the buttons for the kinds. */
export const kindGap = 8;
/** What the word of a button needs at the ordinary text size. */
const kindWidth = 76;

/** How many of `count` buttons stand beside each other, in rows as even as possible. */
export function kindColumns(count: number, width: number, fontScale: number) {
  const fitting = Math.max(
    1,
    Math.floor((width + kindGap) / (kindWidth * fontScale + kindGap)),
  );
  return Math.ceil(count / Math.ceil(count / fitting));
}
