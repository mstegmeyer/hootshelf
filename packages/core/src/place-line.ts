type Copy = {
  location: { id: string } | null;
  loan: { contactName: string; dueOn?: string | null } | null;
};
type Book = {
  copies: readonly Copy[];
  files: readonly { format: string }[];
  borrowedFrom?: string | null;
};

export type PlaceLine =
  | { kind: "here"; place: string }
  | { kind: "none" }
  | { kind: "several"; count: number }
  | { kind: "lent"; person: string; dueOn: string | null }
  | { kind: "borrowed"; person: string }
  | { kind: "file" };

/** Where the book stands, as its head says it; null when it is nowhere. */
export function placeLine(
  book: Book,
  placeName: (id: string) => string,
): PlaceLine | null {
  const home = book.copies.filter((copy) => !copy.loan);
  if (home.length > 1) return { kind: "several", count: book.copies.length };
  if (home[0]) {
    const { location } = home[0];
    return location
      ? { kind: "here", place: placeName(location.id) }
      : { kind: "none" };
  }
  if (book.borrowedFrom) {
    return { kind: "borrowed", person: book.borrowedFrom };
  }
  const loan = book.copies[0]?.loan;
  if (loan) {
    return {
      kind: "lent",
      person: loan.contactName,
      dueOn: loan.dueOn ?? null,
    };
  }
  return book.files.length > 0 ? { kind: "file" } : null;
}

export type AddOption = "ebook" | "audiobook" | "copy" | "anotherCopy";

/** What the menu of "In this house" offers: what is missing, and more copies. */
export function addOptions(book: Book): AddOption[] {
  const audio = book.files.some((file) => file.format === "audio");
  const ebook = book.files.some((file) => file.format !== "audio");
  return [
    ...(ebook ? [] : ["ebook" as const]),
    ...(audio ? [] : ["audiobook" as const]),
    book.copies.length === 0 ? "copy" : "anotherCopy",
  ];
}
