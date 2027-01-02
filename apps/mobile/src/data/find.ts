// What the tab Find shows from the phone's copy, and what of the catalogues'
// answers is still worth offering.

import { fold, isCertainMatch, parseBookQuery } from "@hootshelf/core";
import { type LibraryItem, listLibrary, suggestBooks } from "./library.ts";
import { listCurrent, type ReadingItem } from "./reading.ts";
import type { LocalDb } from "./schema.ts";

export type Where =
  | { kind: "lent"; name: string }
  | { kind: "reading"; page: number | null; pageCount: number | null }
  | { kind: "place"; path: string[] }
  | { kind: "file" }
  | { kind: "none" };

/** The one thing worth saying about where a book is. */
export function whereOf(
  item: LibraryItem,
  reading: ReadingItem | undefined,
): Where {
  if (item.lentTo !== null) return { kind: "lent", name: item.lentTo };
  if (reading) {
    return {
      kind: "reading",
      page: reading.page,
      pageCount: reading.book.pageCount,
    };
  }
  if (item.locationPath.length > 0) {
    return { kind: "place", path: item.locationPath };
  }
  return item.files.length > 0 ? { kind: "file" } : { kind: "none" };
}

/**
 * The household's books that a search for `q` finds, titles that start with it
 * first; `close` has books for a typo, only when none is found.
 */
export function findBooks(
  db: LocalDb,
  userId: string,
  q: string,
  isHeld: (bookId: string) => boolean = () => false,
): {
  mine: (LibraryItem & { where: Where })[];
  total: number;
  close: LibraryItem[];
} {
  const text = q.trim();
  if (!text) return { mine: [], total: 0, close: [] };
  const found = listLibrary(db, userId, {
    q: text,
    sort: "title",
  }).items.filter((item) => !isHeld(item.id));
  if (found.length === 0) {
    const close = suggestBooks(db, userId, text).items.filter(
      (item) => !isHeld(item.id),
    );
    return { mine: [], total: 0, close };
  }
  const reads = new Map(
    listCurrent(db, userId).items.map((read) => [read.book.id, read]),
  );
  const start = fold(text);
  const starts = (item: LibraryItem) => fold(item.title).startsWith(start);
  const mine = [
    ...found.filter(starts),
    ...found.filter((item) => !starts(item)),
  ].map((item) => ({ ...item, where: whereOf(item, reads.get(item.id)) }));
  return { mine, total: mine.length, close: [] };
}

const offeredAtMost = 10;

/**
 * The catalogues' books that the library does not have yet. `mine` holds the
 * ids and ISBNs of the library's books.
 */
export function offered<
  C extends {
    title: string;
    isbn13: string | null;
    matches: readonly {
      reason: string;
      book: { id: string; title: string };
    }[];
  },
>(candidates: readonly C[], mine: ReadonlySet<string>): C[] {
  return candidates
    .filter(
      ({ title, isbn13, matches }) =>
        !(isbn13 && mine.has(isbn13)) &&
        !matches.some(
          (match) => mine.has(match.book.id) && isCertainMatch(title, match),
        ),
    )
    .slice(0, offeredAtMost);
}

const typingRestMs = 600;

/**
 * What to ask the catalogues for `q`, and after how long without typing; null
 * while it is too short. A whole ISBN is not typed further, so it goes at once.
 */
export function catalogueAsk(q: string) {
  const query = parseBookQuery(q);
  if (query?.kind === "isbn") {
    return { kind: query.kind, value: query.isbn13, restMs: 0 };
  }
  if (!query || query.text.length < 3) return null;
  return { kind: query.kind, value: query.text, restMs: typingRestMs };
}

/** `text` cut where `q` is found in it, compared as the search does. */
export function foundParts(text: string, q: string) {
  const wanted = fold(q.trim());
  const letters = [...text];
  // The letter of `text` that each folded character comes from.
  const from: number[] = [];
  let folded = "";
  letters.forEach((letter, index) => {
    const plain = fold(letter);
    for (let i = 0; i < plain.length; i++) from.push(index);
    folded += plain;
  });
  const at = wanted ? folded.indexOf(wanted) : -1;
  if (at < 0) return [{ text, found: false }];
  const start = from[at] ?? 0;
  let end = (from[at + wanted.length - 1] ?? start) + 1;
  // Accents written as marks of their own stay with their letter.
  while (end < letters.length && fold(letters[end] ?? "") === "") end++;
  const part = (begin: number, stop: number, found: boolean) => ({
    text: letters.slice(begin, stop).join(""),
    found,
  });
  return [
    part(0, start, false),
    part(start, end, true),
    part(end, letters.length, false),
  ].filter((each) => each.text);
}

/** The ISBN Find offers to keep: the server is away and no book has it. */
export function keepsIsbn(
  asked: ReturnType<typeof catalogueAsk>,
  reachable: boolean,
  found: number,
) {
  return !reachable && found === 0 && asked?.kind === "isbn"
    ? asked.value
    : null;
}
