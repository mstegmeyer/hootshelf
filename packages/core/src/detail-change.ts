import { isValidPageCount, isValidPublishedYear } from "./book-numbers.ts";
import { type DetailBook, type DetailKey, detailRows } from "./detail-rows.ts";
import { normalizeIsbn } from "./isbn.ts";
import { guessSortKey } from "./sort-key.ts";

export type EditedBook = DetailBook;

/** What `PATCH /books/{id}` takes for one row. */
export type BookChange = {
  title?: string;
  subtitle?: string | null;
  authors?: string[];
  narrators?: string[];
  sortAs?: string;
  seriesId?: null;
  seriesName?: string;
  seriesPosition?: number | null;
  genreId?: string | null;
  description?: string | null;
  pageCount?: number | null;
  duration?: number | null;
  publishedYear?: number | null;
  language?: string | null;
  isbns?: string[];
};

export type DetailReason =
  "noTitle" | "noAuthor" | "noNumber" | "noYear" | "noPosition" | "isbnInvalid";

export type DetailChange = { change: BookChange } | { reason: DetailReason };

/** A row's value as it is typed, the names of a list one to a line. */
export function detailDraft(book: EditedBook, key: DetailKey): string {
  const value = detailRows(book).find((row) => row.key === key)?.value;
  return Array.isArray(value) ? value.join("\n") : String(value ?? "");
}

const namesOf = (draft: string) =>
  draft
    .split("\n")
    .map((name) => name.trim())
    .filter(Boolean);

export function detailChange(
  book: EditedBook,
  key: DetailKey,
  draft: string,
): DetailChange {
  const text = draft.trim();
  const change = (change: BookChange) => ({ change });
  switch (key) {
    case "title":
      return text ? change({ title: text }) : { reason: "noTitle" };
    case "authors": {
      const authors = namesOf(draft);
      if (authors.length === 0) return { reason: "noAuthor" };
      // The server guesses anew unless the key comes along.
      const guessed =
        authors[0] !== book.authors[0] &&
        book.sortAs === guessSortKey(book.authors);
      return change({ authors, sortAs: guessed ? "" : book.sortAs });
    }
    case "narrators":
      return change({ narrators: namesOf(draft) });
    case "isbns": {
      const isbns = namesOf(draft).map(normalizeIsbn);
      return isbns.every((isbn) => isbn !== null)
        ? change({ isbns })
        : { reason: "isbnInvalid" };
    }
    case "pageCount":
      return isValidPageCount(text)
        ? change({ pageCount: text ? Number(text) : null })
        : { reason: "noNumber" };
    case "publishedYear":
      return isValidPublishedYear(text)
        ? change({ publishedYear: text ? Number(text) : null })
        : { reason: "noYear" };
    case "seriesPosition": {
      const number = Number(text.replace(",", "."));
      return number >= 0 && number <= 10_000
        ? change({ seriesPosition: text ? number : null })
        : { reason: "noPosition" };
    }
    case "duration":
      return change({ duration: Number(text) || null });
    case "series":
      return change(text ? { seriesName: text } : { seriesId: null });
    case "sortAs":
      return change({ sortAs: text });
    case "subtitle":
    case "description":
    case "language":
    case "genreId":
      return change({ [key]: text || null });
  }
}

/** The change that brings back what the row has now. */
export function detailBefore(book: EditedBook, key: DetailKey): BookChange {
  switch (key) {
    case "series":
      // By name, as the series may be gone with its last book.
      return book.series
        ? {
            seriesName: book.series.name,
            seriesPosition: book.series.position,
          }
        : { seriesId: null };
    case "authors":
      return { authors: book.authors, sortAs: book.sortAs };
    case "genreId":
      return { genreId: book.genre?.id ?? null };
    case "narrators":
      return { narrators: book.narrators ?? [] };
    case "seriesPosition":
      return { seriesPosition: book.series?.position ?? null };
    default:
      return { [key]: book[key] };
  }
}

/** Whether the row still has what `change` gave it. */
export function detailStill(
  book: EditedBook,
  key: DetailKey,
  change: BookChange,
): boolean {
  const now = detailDraft(book, key);
  if (key === "series") {
    return (
      now === (change.seriesName ?? "") &&
      (change.seriesPosition === undefined ||
        change.seriesPosition === (book.series?.position ?? null))
    );
  }
  const value = change[key];
  // An empty sort name is the guessed one.
  if (key === "sortAs" && value === "") {
    return now === guessSortKey(book.authors);
  }
  return (
    now === (Array.isArray(value) ? value.join("\n") : String(value ?? ""))
  );
}

/** What was asked of the catalogues about a book, with the ISBNs it had then. */
export type Compared = {
  asked: string;
  answer: { mine: object; theirs: object };
};

/**
 * What the catalogues still have to offer, for the rows that hold what was
 * compared. Null once the book has other ISBNs.
 */
export function standingOffers(
  book: EditedBook,
  { asked, answer }: Compared,
  kept: readonly DetailKey[],
): Partial<Record<DetailKey, string | number | string[]>> | null {
  if (asked !== book.isbns.join()) return null;
  return Object.fromEntries(
    Object.entries(answer.theirs).filter(
      ([key]) =>
        !kept.includes(key as DetailKey) &&
        detailStill(book, key as DetailKey, answer.mine as BookChange),
    ),
  );
}
