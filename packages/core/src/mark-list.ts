// The one list of a book's highlights and bookmarks.

import { markPlace, sortMarks } from "./marks.ts";

export type MarkFilter = {
  /** "me" and the ids of the people whose highlights are shown. */
  who: readonly string[];
  kind: "all" | "highlights" | "bookmarks";
};

type Own = Parameters<typeof sortMarks>[0][number] & {
  id: string;
  kind: string;
};

/** Another person's highlight, which comes without its place in the book. */
type Shared = { id: string; userId: string; chapter: string | null };

export type MarkEntry<Mine extends Own, Theirs extends Shared> = {
  /** Of a file the book no longer has in this form. */
  earlier: boolean;
} & ({ who: "me"; entry: Mine } | { who: string; entry: Theirs });

const chapterOf = (mark: Own) => {
  const place = markPlace(mark);
  return place && place.format !== "pdf" ? place.title : undefined;
};

/**
 * What `filter` asks for, in the order of the book. One's own marks know their
 * places; others' come in their own book order and follow the last entry of
 * their chapter, or else the one before them.
 */
export function markList<Mine extends Own, Theirs extends Shared>(
  mine: readonly Mine[],
  shared: readonly Theirs[],
  filter: MarkFilter,
): MarkEntry<Mine, Theirs>[] {
  const wanted = (kind: string) =>
    filter.kind === "all" ||
    (kind === "highlight") === (filter.kind === "highlights");
  const { found, earlier } = sortMarks(
    filter.who.includes("me") ? mine.filter((mark) => wanted(mark.kind)) : [],
  );
  const own = (mark: Mine, earlier: boolean) => ({
    who: "me" as const,
    entry: mark,
    earlier,
  });
  const list: MarkEntry<Mine, Theirs>[] = found.map((mark) => own(mark, false));
  const chapters = found.map(chapterOf);
  const theirs = wanted("highlight")
    ? shared.filter((entry) => filter.who.includes(entry.userId))
    : [];
  const after = new Map<string, number>();
  for (const entry of theirs) {
    const from = after.get(entry.userId) ?? 0;
    const inChapter =
      entry.chapter === null ? -1 : chapters.lastIndexOf(entry.chapter);
    const at =
      inChapter >= from ? inChapter + 1 : from > 0 ? from : list.length;
    list.splice(at, 0, { who: entry.userId, entry, earlier: false });
    chapters.splice(at, 0, entry.chapter ?? undefined);
    after.set(entry.userId, at + 1);
  }
  return [...list, ...earlier.map((mark) => own(mark, true))];
}

/**
 * Whose marks a list starts with: your own, so that nobody is told the plot by
 * what others marked. Without any, it is for theirs that the list was opened.
 */
export const startingWho = (
  mine: number,
  sharers: readonly { id: string }[],
) => (mine > 0 ? ["me"] : sharers.map(({ id }) => id));
