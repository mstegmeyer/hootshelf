// The plan for adding to a book that is already in the library, shared by the
// web and the phone. Inputs are plain types: the fields the rule reads.

import { areSameButForBrackets, mayBeOtherVolume } from "./title-match.ts";

export type MatchFormat = "paperback" | "hardcover" | "other";
export type MatchFileFormat = "epub" | "pdf" | "audio";

/** A book of the library that a lookup or upload may belong to, as far as the rule reads it. */
export type PlanMatch = {
  book: { id: string; isbns: readonly string[] };
  reason: string;
  files: readonly { format: string }[];
  reading: unknown;
};

/** The file to attach: its upload id and format (an audiobook is `audio`). */
export type PlanFile = { id: string; format: MatchFileFormat };

export type PlanOwnership = {
  kind: "library" | "borrowed" | "reading-list";
  locationId: string | null;
  format: MatchFormat | null;
  person: { id: string } | { name: string } | null;
  /** The day a loan began, when it was recorded earlier than now (an offline scan). */
  borrowedOn?: string;
  /** The day a borrowed book should go back by, if one was agreed. */
  dueOn?: string | null;
};

export type MatchAction =
  | { kind: "file"; bookId: string; upload: string; replace: boolean }
  | {
      kind: "copy";
      bookId: string;
      locationId: string | null;
      format: MatchFormat | null;
    }
  | {
      kind: "borrowed";
      bookId: string;
      contact: { id: string } | { name: string };
      startedOn: string;
      dueOn?: string;
    }
  | { kind: "want"; bookId: string; date: string }
  | { kind: "status-kept"; bookId: string };

export type AddToMatchPlan = {
  /** Sent to `PATCH /books/{id}` when the lookup brings an ISBN the book lacks. */
  patchIsbns: string[] | null;
  action: MatchAction;
};

/** The match that already carries the lookup's ISBN, if there is one. */
export const isbnMatchOf = <M extends Pick<PlanMatch, "reason">>(
  matches: readonly M[],
) => matches.find((match) => match.reason === "isbn") ?? null;

type NamedMatch = { reason: string; book: { title: string } };

/**
 * Whether a match of the book called `title` is that book beyond doubt. One
 * that may be another volume, or whose title has the subtitle in it, is only
 * offered: nothing is added to it unasked.
 */
export const isCertainMatch = (title: string, match: NamedMatch) =>
  match.reason === "isbn" ||
  (areSameButForBrackets(title, match.book.title) &&
    !mayBeOtherVolume(title, match.book.title));

/**
 * Whether the household holds a book that a catalogue result matches, by its
 * ISBN or by its title and author: a copy, a file or a borrowed one.
 */
export const isInLibrary = ({
  title,
  matches,
}: {
  title: string;
  matches: readonly (NamedMatch & {
    copies: readonly unknown[];
    files: readonly unknown[];
    borrowed: unknown;
  })[];
}) =>
  matches.some(
    (match) =>
      isCertainMatch(title, match) &&
      (match.copies.length > 0 ||
        match.files.length > 0 ||
        Boolean(match.borrowed)),
  );

/**
 * The matches a user chooses between. When one book already has the ISBN, it
 * is the only book that can take it; otherwise every title-and-author match is
 * offered alongside creating a new book.
 */
export const matchesToChoose = <M extends Pick<PlanMatch, "reason">>(
  matches: readonly M[],
) => {
  const exact = isbnMatchOf(matches);
  return exact ? [exact] : [...matches];
};

/**
 * Which of the library's books a found one is: the id of the one match that is
 * certainly it, null for a new book, and undefined while `unsure`, when only
 * the person can tell among the `likely` ones.
 */
export function whichBook<
  M extends NamedMatch & { book: { id: string; title: string } },
>(title: string, matches: readonly M[]) {
  const likely = matchesToChoose(matches);
  const certain = likely.filter((match) => isCertainMatch(title, match));
  const unsure =
    likely.length > 0 && (certain.length !== 1 || likely.length > 1);
  const chosen = unsure ? undefined : (certain[0]?.book.id ?? null);
  return { likely, certain, unsure, chosen };
}

/** Whether attaching `file` to `match` will replace an existing file of the same format. */
export const replacesExistingFile = (
  match: Pick<PlanMatch, "files">,
  file: Pick<PlanFile, "format">,
) => match.files.some((existing) => existing.format === file.format);

/** The book's ISBNs with `isbn13` added, or null when it already has it (or there is none). */
export const extraIsbns = (
  match: Pick<PlanMatch, "book">,
  isbn13: string | null,
) =>
  isbn13 && !match.book.isbns.includes(isbn13)
    ? [...match.book.isbns, isbn13]
    : null;

/** Whether choosing "reading list" on `match` would leave an existing status as it is. */
export const hasReadingUnchanged = (
  match: Pick<PlanMatch, "reading"> | null,
  ownership: Pick<PlanOwnership, "kind">,
  file: unknown,
) =>
  !file &&
  match !== null &&
  ownership.kind === "reading-list" &&
  match.reading !== null;

/**
 * Decides the exact requests to add to a known book: optionally adding a new
 * ISBN, then adding a file, a copy, a borrowed loan or "want to read" (without
 * overwriting an existing reading status). A loan starts on `ownership.borrowedOn`
 * when it has one, otherwise on `today`.
 */
export function planAddToMatch(
  match: PlanMatch,
  {
    file,
    ownership,
    isbn13,
    today,
  }: {
    file?: PlanFile;
    ownership: PlanOwnership;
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
        startedOn: ownership.borrowedOn ?? today,
        ...(ownership.dueOn ? { dueOn: ownership.dueOn } : {}),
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
      locationId: ownership.locationId,
      format: ownership.format,
    },
  };
}
