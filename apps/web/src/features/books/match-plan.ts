import { copyFormat } from "./copy-dialogs";
import type { Ownership } from "./ownership";
import type { BookMatch } from "./queries";

export type StagedFile =
  | { id: string; kind: "ebook"; format: "epub" | "pdf" | "audio" }
  | { id: string; kind: "audiobook" };

export type MatchAction =
  | { kind: "file"; bookId: string; upload: string; replace: boolean }
  | {
      kind: "copy";
      bookId: string;
      locationId: string | null;
      format: ReturnType<typeof copyFormat>;
    }
  | {
      kind: "borrowed";
      bookId: string;
      contact: { id: string } | { name: string };
      startedOn: string;
    }
  | { kind: "want"; bookId: string; date: string }
  | { kind: "status-kept"; bookId: string };

export type AddToMatchPlan = {
  /** Sent to `PATCH /books/{id}` when the lookup brings an ISBN the book lacks. */
  patchIsbns: string[] | null;
  action: MatchAction;
};

/** The match that already carries the lookup's ISBN, if there is one. */
export const isbnMatchOf = (matches: readonly BookMatch[]) =>
  matches.find((match) => match.reason === "isbn") ?? null;

/**
 * The matches a user chooses between. When one book already has the ISBN, it
 * is the only book that can take it; otherwise every title-and-author match is
 * offered alongside creating a new book.
 */
export const matchesToChoose = (matches: readonly BookMatch[]) => {
  const exact = isbnMatchOf(matches);
  return exact ? [exact] : [...matches];
};

/** Whether the user can still create a separate book instead of adding to a match. */
export const canCreateSeparate = (matches: readonly BookMatch[]) =>
  isbnMatchOf(matches) === null;

export const fileFormatOf = (
  file: Pick<StagedFile, "kind"> & { format?: "epub" | "pdf" | "audio" },
) =>
  file.kind === "audiobook"
    ? ("audio" as const)
    : (file.format ?? ("epub" as const));

/** Whether attaching `file` to `match` will replace an existing file of the same format. */
export const replacesExistingFile = (
  match: BookMatch,
  file: Pick<StagedFile, "kind"> & { format?: "epub" | "pdf" | "audio" },
) => match.files.some((existing) => existing.format === fileFormatOf(file));

/** The book's ISBNs with `isbn13` added, or null when it already has it (or there is none). */
export const extraIsbns = (match: BookMatch, isbn13: string | null) =>
  isbn13 && !match.book.isbns.includes(isbn13)
    ? [...match.book.isbns, isbn13]
    : null;

/** Whether choosing "reading list" on `match` would leave an existing status as it is. */
export const hasReadingUnchanged = (
  match: BookMatch | null,
  ownership: Ownership,
  file: unknown,
) =>
  !file &&
  match !== null &&
  ownership.kind === "reading-list" &&
  match.reading !== null;

/**
 * Decides the exact requests to add to a known book: optionally adding a new
 * ISBN, then adding a file, a copy, a borrowed loan or "want to read" (without
 * overwriting an existing reading status).
 */
export function planAddToMatch(
  match: BookMatch,
  {
    file,
    ownership,
    isbn13,
    today,
  }: {
    file?: StagedFile;
    ownership: Ownership;
    isbn13: string | null;
    today: string;
  },
): AddToMatchPlan {
  const patchIsbns = extraIsbns(match, isbn13);
  if (file) {
    return {
      patchIsbns,
      action: {
        kind: "file",
        bookId: match.book.id,
        upload: file.id,
        replace: replacesExistingFile(match, file),
      },
    };
  }
  if (ownership.kind === "borrowed" && ownership.person) {
    const person = ownership.person;
    return {
      patchIsbns,
      action: {
        kind: "borrowed",
        bookId: match.book.id,
        contact: "name" in person ? { name: person.name.trim() } : person,
        startedOn: today,
      },
    };
  }
  if (ownership.kind === "reading-list") {
    return {
      patchIsbns,
      action: match.reading
        ? { kind: "status-kept", bookId: match.book.id }
        : { kind: "want", bookId: match.book.id, date: today },
    };
  }
  return {
    patchIsbns,
    action: {
      kind: "copy",
      bookId: match.book.id,
      locationId: ownership.locationId || null,
      format: copyFormat(ownership.format),
    },
  };
}
