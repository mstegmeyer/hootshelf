import { createHash } from "node:crypto";
import {
  type HighlightColour,
  parseAudioPlace,
  parseEpubPlace,
  sameRecording,
  sortMarks,
} from "@hootshelf/core";
import { and, asc, eq, isNotNull, ne } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import {
  audioTrack,
  book,
  bookFile,
  type fileFormats,
  mark,
  type markKinds,
  user,
} from "../../db/schema.ts";

type Format = (typeof fileFormats)[number];

export type MarkInput = {
  bookId: string;
  format: Format;
  kind?: (typeof markKinds)[number];
  colour?: HighlightColour | null;
  shared?: boolean;
  locator: string;
  fileId?: string | null;
  time?: number | null;
  duration?: number | null;
  note?: string | null;
  found?: boolean;
};

const fields = {
  id: mark.id,
  bookId: mark.bookId,
  fileId: mark.fileId,
  format: mark.format,
  kind: mark.kind,
  colour: mark.colour,
  sharedAt: mark.sharedAt,
  locator: mark.locator,
  time: mark.time,
  duration: mark.duration,
  note: mark.note,
  found: mark.found,
  createdAt: mark.createdAt,
  updatedAt: mark.updatedAt,
};

const answered = <Stored extends { sharedAt: number | null }>({
  sharedAt,
  ...stored
}: Stored) => ({ ...stored, shared: sharedAt !== null });

/**
 * The person's marks, oldest first; with `bookId`, those in that book. Highlights
 * come only when asked for, so that an app without them shows none as a bookmark.
 */
export const listMarks = (
  db: Pick<Db, "select">,
  userId: string,
  { bookId, highlights }: { bookId?: string; highlights?: boolean } = {},
) =>
  db
    .select(fields)
    .from(mark)
    .where(
      and(
        eq(mark.userId, userId),
        bookId === undefined ? undefined : eq(mark.bookId, bookId),
        highlights ? undefined : eq(mark.kind, "bookmark"),
      ),
    )
    .orderBy(asc(mark.createdAt), asc(mark.id))
    .all()
    .map(answered);

/** `items`, or `null` when `known` is the hash of just these: a device that has them need not take them again. */
function unlessKnown<Item>(items: Item[], known?: string) {
  const hash = createHash("sha256").update(JSON.stringify(items)).digest("hex");
  return { hash, items: hash === known ? null : items };
}

export const allMarks = (
  db: Db,
  userId: string,
  { known, highlights }: { known?: string; highlights?: boolean },
) => unlessKnown(listMarks(db, userId, { highlights }), known);

/**
 * The highlights other people share, by book and person, each in book order.
 * Only what sharing shows: passage, note, chapter and name.
 */
export function sharedHighlights(
  db: Db,
  userId: string,
  { bookId, known }: { bookId?: string; known?: string },
) {
  const rows = db
    .select({ ...fields, userId: mark.userId, userName: user.name })
    .from(mark)
    .innerJoin(user, eq(user.id, mark.userId))
    .where(
      and(
        ne(mark.userId, userId),
        isNotNull(mark.sharedAt),
        bookId === undefined ? undefined : eq(mark.bookId, bookId),
      ),
    )
    .orderBy(
      asc(mark.bookId),
      asc(user.name),
      asc(user.id),
      asc(mark.createdAt),
    )
    .all();
  const people = Map.groupBy(rows, (row) => `${row.bookId} ${row.userId}`);
  const items = [...people.values()].flatMap((theirs) => {
    const { found, earlier } = sortMarks(theirs);
    return [...found, ...earlier].map((row) => {
      const place = parseEpubPlace(row.locator);
      return {
        id: row.id,
        userId: row.userId,
        userName: row.userName,
        bookId: row.bookId,
        colour: row.colour as HighlightColour,
        passage: place?.text.highlight ?? "",
        chapter: place?.title ?? null,
        note: row.note,
      };
    });
  });
  return unlessKnown(items, known);
}

/** The book's file of the format, and how long it plays when it is an audiobook. */
export function fileOf(db: Pick<Db, "select">, bookId: string, format: Format) {
  const file = db
    .select({ id: bookFile.id, createdAt: bookFile.createdAt })
    .from(bookFile)
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, format)))
    .get();
  if (!file) return undefined;
  const duration =
    format === "audio"
      ? db
          .select({ duration: audioTrack.duration })
          .from(audioTrack)
          .where(eq(audioTrack.fileId, file.id))
          .all()
          .reduce((sum, track) => sum + track.duration, 0)
      : null;
  return { ...file, duration };
}

/**
 * Keeps a mark under the client's id. Sent again, only its note changes, and a
 * highlight's colour and sharing: the place may have moved since with the book's
 * file.
 */
export function saveMark(db: Db, userId: string, id: string, input: MarkInput) {
  return db.transaction((tx) => {
    const stored = tx
      .select({
        userId: mark.userId,
        kind: mark.kind,
        sharedAt: mark.sharedAt,
      })
      .from(mark)
      .where(eq(mark.id, id))
      .get();
    if (stored && stored.userId !== userId) {
      throw new ApiError(404, "not_found", "Bookmark not found");
    }
    const note = input.note?.trim() || null;
    const sharedAt = (since: number | null) =>
      input.shared ? (since ?? Date.now()) : null;
    if (stored) {
      const changes = {
        ...(input.note !== undefined && { note }),
        ...(stored.kind === "highlight" && {
          ...(input.colour && { colour: input.colour }),
          ...(input.shared !== undefined && {
            sharedAt: sharedAt(stored.sharedAt),
          }),
        }),
      };
      if (Object.keys(changes).length > 0) {
        tx.update(mark).set(changes).where(eq(mark.id, id)).run();
      }
    } else {
      const found = tx
        .select({ id: book.id })
        .from(book)
        .where(eq(book.id, input.bookId))
        .get();
      if (!found) throw new ApiError(404, "not_found", "Book not found");
      const file = fileOf(tx, input.bookId, input.format);
      tx.insert(mark)
        .values({
          id,
          userId,
          bookId: input.bookId,
          fileId: file?.id ?? null,
          format: input.format,
          kind: input.kind ?? "bookmark",
          colour: input.colour ?? null,
          sharedAt: sharedAt(null),
          locator: input.locator,
          time: input.time ?? null,
          duration: input.duration ?? null,
          note,
          found:
            (input.found ?? true) &&
            // Set offline, in a recording that has been replaced since.
            !(
              input.format === "audio" &&
              file &&
              !sameRecording(input.duration ?? null, file.duration)
            ),
        })
        .run();
    }
    const saved = tx.select(fields).from(mark).where(eq(mark.id, id)).get();
    return answered(saved as NonNullable<typeof saved>);
  });
}

export function deleteMark(db: Db, userId: string, id: string) {
  db.delete(mark)
    .where(and(eq(mark.id, id), eq(mark.userId, userId)))
    .run();
}

/** Whether the locator is an EPUB's, a PDF's or an audiobook's, as `format` says. */
export function isPlace(format: Format, locator: string) {
  if (format === "epub") return parseEpubPlace(locator) !== null;
  if (format === "pdf") return /^\d{1,9}$/.test(locator);
  return parseAudioPlace(locator) !== null;
}
