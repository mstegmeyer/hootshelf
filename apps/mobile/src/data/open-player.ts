import { and, eq } from "drizzle-orm";
import { isDownloaded } from "./downloads.ts";
import { book, bookFile, type LocalDb, setting } from "./schema.ts";

/** What the mini player needs to draw itself. */
export type PlayerBook = {
  id: string;
  title: string;
  authors: string[];
  thumbnailUrl: string | null;
};

/** The audiobook the player has open, kept so that it comes back after the app was ended. */
export type OpenPlayer = { book: PlayerBook; fileId: string };

/** The `setting` row holding the open audiobook; signing out empties it with the table. */
const OPEN_PLAYER = "player.open";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads a stored open audiobook; `null` when there is none or it is malformed. */
export function parseOpenPlayer(stored: string | null): OpenPlayer | null {
  if (stored === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return null;
  }
  if (!isRecord(value) || !isRecord(value.book)) return null;
  const { fileId } = value;
  const { id, title, authors, thumbnailUrl } = value.book;
  if (
    typeof fileId !== "string" ||
    fileId === "" ||
    typeof id !== "string" ||
    id === "" ||
    typeof title !== "string" ||
    !Array.isArray(authors) ||
    !authors.every((author) => typeof author === "string") ||
    (thumbnailUrl !== null && typeof thumbnailUrl !== "string")
  ) {
    return null;
  }
  return { book: { id, title, authors, thumbnailUrl }, fileId };
}

/** Keeps the open audiobook. Nothing on screen reads it, so subscribers are not told. */
export function rememberOpenPlayer(db: LocalDb, open: OpenPlayer) {
  const value = JSON.stringify(open);
  db.insert(setting)
    .values({ key: OPEN_PLAYER, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
}

/** Forgets the open audiobook, as closing the player does. */
export function forgetOpenPlayer(db: LocalDb) {
  db.delete(setting).where(eq(setting.key, OPEN_PLAYER)).run();
}

/** The kept open audiobook as stored, malformed or not; `null` when none is kept. */
export function storedOpenPlayer(db: LocalDb): OpenPlayer | null {
  const row = db
    .select()
    .from(setting)
    .where(eq(setting.key, OPEN_PLAYER))
    .get();
  return parseOpenPlayer(row?.value ?? null);
}

/**
 * Whether the player can still play this audiobook from the local copy: the
 * book and its audiobook file are in the library and the file is on the
 * device (the phone's player plays only downloaded audiobooks).
 */
export function stillPlayable(
  db: LocalDb,
  { bookId, fileId }: { bookId: string; fileId: string },
): boolean {
  // Runs on every change while the player is open, so it reads no more than it needs.
  const file = db
    .select({ id: bookFile.id })
    .from(bookFile)
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .where(
      and(
        eq(bookFile.id, fileId),
        eq(bookFile.bookId, bookId),
        eq(bookFile.format, "audio"),
      ),
    )
    .get();
  return file !== undefined && isDownloaded(db, fileId);
}

/**
 * The audiobook to bring back in the player after the app was ended, or
 * `null`. A malformed entry, or one whose book or file is gone from the local
 * library or from the device, is forgotten.
 */
export function openPlayerToRestore(db: LocalDb): OpenPlayer | null {
  const open = storedOpenPlayer(db);
  if (open && stillPlayable(db, { bookId: open.book.id, fileId: open.fileId }))
    return open;
  forgetOpenPlayer(db);
  return null;
}
