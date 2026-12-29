import { join } from "node:path";
import { dayEntry, pageAt } from "@hootshelf/core";
import { and, eq } from "drizzle-orm";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../db/client.ts";
import {
  appPassword,
  bookFile,
  bookFileDigest,
  kosyncPlace,
  readingPosition,
} from "../../db/schema.ts";
import { koreaderPlaceInFile } from "../books/epub-files.ts";
import { findBook } from "../books/find.ts";
import { serverToday } from "../demo/dates.ts";
import { savePosition } from "../reading/positions.ts";
import { addProgress } from "../reading/progress.ts";
import {
  finish,
  getMyReading,
  readThroughs,
  setStatus,
} from "../reading/status.ts";

/** The position's locator: neither JSON nor a page, so readers go by share. */
const koreaderLocator = "koreader";

/** How far into a finished book a push still counts as starting it again. */
const restartBelow = 0.05;

export type Push = {
  document: string;
  progress: string;
  percentage: number;
  device: string;
  device_id: string;
};

/** The e-book KOReader means; null when none or several books have the name. */
function findDocument(db: Db, digest: string) {
  const files = db
    .select({ fileId: bookFile.id, bookId: bookFile.bookId })
    .from(bookFileDigest)
    .innerJoin(bookFile, eq(bookFile.id, bookFileDigest.fileId))
    .where(eq(bookFileDigest.digest, digest))
    .all();
  const [first] = files;
  if (!first || files.some((file) => file.bookId !== first.bookId)) return null;
  return first;
}

export function push(
  db: Db,
  clock: Clock,
  { userId, passwordId }: { userId: string; passwordId: string },
  input: Push,
) {
  db.transaction(() => {
    const found = findDocument(db, input.document);
    db.update(appPassword)
      .set({ unknownBookAt: found ? null : clock.now() })
      .where(eq(appPassword.id, passwordId))
      .run();
    if (!found) return;
    const { fileId, bookId } = found;
    const { percentage, progress } = input;
    const last = db
      .select()
      .from(kosyncPlace)
      .where(
        and(
          eq(kosyncPlace.userId, userId),
          eq(kosyncPlace.fileId, fileId),
          eq(kosyncPlace.deviceId, input.device_id),
        ),
      )
      .get();
    // Closing without reading, or sending again.
    if (last?.percentage === percentage && last.progress === progress) return;

    const reachedAt = clock.now();
    const place = {
      device: input.device,
      digest: input.document,
      percentage,
      progress,
      reachedAt,
    };
    db.insert(kosyncPlace)
      .values({ userId, fileId, deviceId: input.device_id, ...place })
      .onConflictDoUpdate({
        target: [kosyncPlace.userId, kosyncPlace.fileId, kosyncPlace.deviceId],
        set: place,
      })
      .run();
    savePosition(
      db,
      userId,
      fileId,
      { locator: koreaderLocator, fraction: percentage, reachedAt },
      clock,
    );
    updateReading(db, clock, userId, bookId, percentage);
  });
}

function updateReading(
  db: Db,
  clock: Clock,
  userId: string,
  bookId: string,
  percentage: number,
) {
  const today = serverToday(clock);
  const [before] = readThroughs(db, userId, bookId);
  if (before?.status !== "reading") {
    if (before?.status === "read" && percentage > restartBelow) return;
    setStatus(db, clock, userId, bookId, "reading", today);
  }
  const current = getMyReading(db, userId, bookId).current;
  if (!current) return;
  // A phone further east may have recorded a later day than the server's.
  const date = [
    today,
    current.startedOn ?? today,
    ...current.entries.map((entry) => entry.date),
  ]
    .sort()
    .at(-1) as string;
  if (percentage >= 1) {
    finish(db, clock, userId, bookId, { date, format: "ebook" });
    return;
  }
  const { pageCount } = findBook(db, bookId);
  if (!pageCount) return;
  addProgress(db, clock, userId, bookId, {
    date,
    page: pageAt(percentage, pageCount),
    id: dayEntry(current.entries, date)?.id,
    automatic: true,
  });
}

/**
 * The place in KOReader's terms; null when the file cannot tell. KOReader goes
 * to page 1 for anything it does not understand.
 */
async function progressAt(
  db: Db,
  ebookDir: string,
  fileId: string,
  fraction: number,
) {
  const file = db
    .select({ path: bookFile.path })
    .from(bookFile)
    .where(eq(bookFile.id, fileId))
    .get();
  if (!file) return null;
  try {
    return await koreaderPlaceInFile(join(ebookDir, file.path), fraction);
  } catch (error) {
    console.error(`No place for KOReader in ${file.path}:`, error);
    return null;
  }
}

/** Where to go on; empty when there is nothing to go on from. */
export async function pull(
  db: Db,
  ebookDir: string,
  userId: string,
  document: string,
) {
  const found = findDocument(db, document);
  if (!found) return {};
  const position = db
    .select()
    .from(readingPosition)
    .where(
      and(
        eq(readingPosition.userId, userId),
        eq(readingPosition.fileId, found.fileId),
      ),
    )
    .get();
  if (!position) return {};
  // The push that wrote the position, unless it moved on in Hootshelf since.
  const place = db
    .select()
    .from(kosyncPlace)
    .where(
      and(
        eq(kosyncPlace.userId, userId),
        eq(kosyncPlace.fileId, found.fileId),
        eq(kosyncPlace.reachedAt, position.reachedAt),
      ),
    )
    .get();
  // KOReader's own place means nothing in another copy of the file.
  const own = place?.digest === document;
  const progress = own
    ? place.progress
    : await progressAt(db, ebookDir, found.fileId, position.fraction);
  if (progress === null) return {};
  return {
    document,
    percentage: position.fraction,
    progress,
    device: own ? place.device : "Hootshelf",
    device_id: own ? place.deviceId : "hootshelf",
    timestamp: Math.floor(position.reachedAt / 1000),
  };
}
