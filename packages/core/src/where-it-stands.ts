// Where the household has a book that a lookup matched, said before it is
// added again. One rule for the web and the phone.

export type StandingMatch = {
  book: { id: string };
  copies: readonly {
    location: { path: readonly string[] } | null;
    loan: { contactName: string } | null;
  }[];
  files: readonly { format: string }[];
  borrowed: { contactName: string } | null;
};

export type Standing = { bookId: string } & (
  | { text: "here"; place?: string }
  | { text: "lent" | "borrowed"; person: string }
  | { text: "file"; format: "ebook" | "audiobook" }
);

/**
 * A copy at home says more than one that is lent, that more than a file, and
 * that more than a borrowed book. Null when the household holds none of the
 * matches. Pass only matches that are certainly the book in question.
 */
export function whereItStands(
  matches: readonly StandingMatch[],
): Standing | null {
  for (const { book, copies } of matches) {
    const home = copies.find((copy) => !copy.loan);
    if (!home) continue;
    // A place without a name of its own stands under its room.
    const place = home.location?.path.filter(Boolean).at(-1);
    return { bookId: book.id, text: "here", ...(place && { place }) };
  }
  for (const { book, copies } of matches) {
    const person = copies[0]?.loan?.contactName;
    if (person) return { bookId: book.id, text: "lent", person };
  }
  for (const { book, files } of matches) {
    if (files.length === 0) continue;
    const format = files.some((file) => file.format !== "audio")
      ? "ebook"
      : "audiobook";
    return { bookId: book.id, text: "file", format };
  }
  for (const { book, borrowed } of matches) {
    if (borrowed) {
      return {
        bookId: book.id,
        text: "borrowed",
        person: borrowed.contactName,
      };
    }
  }
  return null;
}
