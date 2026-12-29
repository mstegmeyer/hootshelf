export const readFormats = ["print", "ebook", "audiobook"] as const;

export type ReadFormat = (typeof readFormats)[number];

/** The latest progress entry of a read, and whether the app logged it. */
export type LatestEntry = {
  page: number | null;
  time: number | null;
  automatic: boolean | null;
};

/**
 * The forms the household has of a book, in the order of `readFormats`. A
 * borrowed book is a paper copy, so it counts as print.
 */
export function ownedFormats(book: {
  copies: readonly unknown[];
  files: readonly { format: string }[];
  borrowed: boolean;
}): ReadFormat[] {
  const owned = new Set<ReadFormat>();
  if (book.copies.length > 0 || book.borrowed) owned.add("print");
  for (const file of book.files) {
    owned.add(file.format === "audio" ? "audiobook" : "ebook");
  }
  return readFormats.filter((format) => owned.has(format));
}

/**
 * The format a latest entry proves. An automatic page is logged while an e-book
 * is read; a page entered by hand could be any form, so it proves nothing.
 */
export function loggedFormat(latest: LatestEntry | null): ReadFormat | null {
  if (latest === null) return null;
  if (latest.time !== null) return "audiobook";
  if (latest.page !== null && latest.automatic === true) return "ebook";
  return null;
}

/** The format a finished read gets: the logged one, else the only owned one. */
export function finishedFormat(
  latest: LatestEntry | null,
  owned: readonly ReadFormat[],
): ReadFormat | null {
  const logged = loggedFormat(latest);
  if (logged !== null) return logged;
  return owned.length === 1 ? (owned[0] ?? null) : null;
}
