/** What a player shows of its audiobook; each app names the picture's field. */
export type PlayerBook<Picture extends string> = {
  id: string;
  title: string;
  authors: string[];
} & Record<Picture, string | null>;

/** The audiobook a player has open, as it is stored to bring it back. */
export type OpenPlayer<Picture extends string> = {
  book: PlayerBook<Picture>;
  fileId: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads a stored open audiobook; `null` when there is none or it is malformed. */
export function parseOpenPlayer<Picture extends string>(
  stored: string | null,
  picture: Picture,
): OpenPlayer<Picture> | null {
  if (stored === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return null;
  }
  if (!isRecord(value) || !isRecord(value.book)) return null;
  const { fileId } = value;
  const { id, title, authors } = value.book;
  const url = value.book[picture];
  if (
    typeof fileId !== "string" ||
    fileId === "" ||
    typeof id !== "string" ||
    id === "" ||
    typeof title !== "string" ||
    !Array.isArray(authors) ||
    !authors.every((author) => typeof author === "string") ||
    (url !== null && typeof url !== "string")
  ) {
    return null;
  }
  const book = { id, title, authors, [picture]: url };
  return { book: book as PlayerBook<Picture>, fileId };
}
