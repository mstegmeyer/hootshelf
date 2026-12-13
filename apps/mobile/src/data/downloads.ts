import { asc, eq } from "drizzle-orm";
import { listCurrent } from "./reading.ts";
import {
  book,
  bookFile,
  download,
  type LocalDb,
  readingPosition,
  setting,
} from "./schema.ts";
import { dataChanged } from "./version.ts";

type FileFormat = (typeof bookFile.$inferSelect)["format"];
export type DownloadWay = "hand" | "auto";
/** A library file as the device fetches it; `size` is the server's. */
export type DownloadTarget = {
  fileId: string;
  bookId: string;
  format: FileFormat;
  size: number;
};
export type PlannedDownload = DownloadTarget & { how: DownloadWay };
export type DownloadPlan = { fetch: PlannedDownload[]; remove: string[] };
/** A file on the device; `size` is its bytes there. */
export type DownloadItem = DownloadTarget & { title: string; how: DownloadWay };

const MOBILE_DATA = "mobileData";

/** Notes a file now on the device; `size` is its bytes there. "hand" wins over "auto". */
export function recordDownload(
  db: LocalDb,
  file: PlannedDownload,
  now = Date.now(),
) {
  const how: DownloadWay =
    file.how === "hand" || findDownload(db, file.fileId)?.how === "hand"
      ? "hand"
      : "auto";
  const row = {
    bookId: file.bookId,
    format: file.format,
    how,
    size: file.size,
    downloadedAt: now,
  };
  db.insert(download)
    .values({ fileId: file.fileId, ...row })
    .onConflictDoUpdate({ target: download.fileId, set: row })
    .run();
  dataChanged();
}

/** The person removed it, or cancelled it on its way: no longer downloaded, and its book is not fetched by itself while it is being read. Works for a file that has no row yet. */
export function declineDownload(
  db: LocalDb,
  file: DownloadTarget,
  now = Date.now(),
) {
  const row = {
    bookId: file.bookId,
    format: file.format,
    how: "declined" as const,
    size: 0,
    downloadedAt: now,
  };
  db.insert(download)
    .values({ fileId: file.fileId, ...row })
    .onConflictDoUpdate({ target: download.fileId, set: row })
    .run();
  dataChanged();
}

export function declineAllDownloads(db: LocalDb) {
  db.update(download).set({ how: "declined", size: 0 }).run();
  dataChanged();
}

export function forgetDownload(db: LocalDb, fileId: string) {
  db.delete(download).where(eq(download.fileId, fileId)).run();
  dataChanged();
}

export function findDownload(db: LocalDb, fileId: string) {
  return (
    db.select().from(download).where(eq(download.fileId, fileId)).get() ?? null
  );
}

/** The file is on the device; a declined row does not count. */
export function isDownloaded(db: LocalDb, fileId: string) {
  const row = findDownload(db, fileId);
  return row !== null && row.how !== "declined";
}

/** The names the downloaded files have in the folder: `<fileId>.<format>`, and `<fileId>` for an audiobook's folder. */
export function downloadedFileNames(db: LocalDb) {
  return new Set(
    db
      .select()
      .from(download)
      .all()
      .filter((row) => row.how !== "declined")
      .map((row) =>
        row.format === "audio" ? row.fileId : `${row.fileId}.${row.format}`,
      ),
  );
}

/** The files on the device by book title, and their bytes together. */
export function listDownloads(db: LocalDb) {
  const items = db
    .select({
      fileId: download.fileId,
      bookId: download.bookId,
      format: download.format,
      size: download.size,
      title: book.title,
      how: download.how,
    })
    .from(download)
    .innerJoin(book, eq(book.id, download.bookId))
    .orderBy(asc(book.foldedTitle), asc(download.format))
    .all()
    .filter((row): row is DownloadItem => row.how !== "declined");
  return { items, totalSize: items.reduce((sum, { size }) => sum + size, 0) };
}

export function mobileDataAllowed(db: LocalDb) {
  return (
    db.select().from(setting).where(eq(setting.key, MOBILE_DATA)).get()
      ?.value === "true"
  );
}

export function allowMobileData(db: LocalDb, allowed: boolean) {
  const value = String(allowed);
  db.insert(setting)
    .values({ key: MOBILE_DATA, value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
  dataChanged();
}

/** Whether the device opens the file itself. */
export function opensHere(
  file: { format: FileFormat; isProtected: boolean },
  device: { opensPdf: boolean },
) {
  switch (file.format) {
    case "epub":
      return !file.isProtected;
    case "pdf":
      return device.opensPdf;
    case "audio":
      return true;
  }
}

type FileRow = typeof bookFile.$inferSelect;

function chooseToOpen(
  ofBook: FileRow[],
  reachedAt: Map<string, number>,
  device: { opensPdf: boolean },
) {
  const openable = ofBook.filter((file) => opensHere(file, device));
  const lastRead = openable
    .filter((file) => reachedAt.has(file.id))
    .sort((a, b) => (reachedAt.get(b.id) ?? 0) - (reachedAt.get(a.id) ?? 0))[0];
  return (
    lastRead ??
    (["epub", "pdf", "audio"] as const)
      .map((format) => openable.find((file) => file.format === format))
      .find((file) => file !== undefined)
  );
}

/** The file "Continue" opens: the one read last among those that open here, else the EPUB, the PDF, the audiobook; null when none opens. */
export function fileToOpen(
  db: LocalDb,
  bookId: string,
  device: { opensPdf: boolean },
): DownloadTarget | null {
  const ofBook = db
    .select()
    .from(bookFile)
    .where(eq(bookFile.bookId, bookId))
    .all();
  const reachedAt = new Map(
    db
      .select()
      .from(readingPosition)
      .all()
      .map((position) => [position.fileId, position.reachedAt]),
  );
  const file = chooseToOpen(ofBook, reachedAt, device);
  return file
    ? {
        fileId: file.id,
        bookId: file.bookId,
        format: file.format,
        size: file.size,
      }
    : null;
}

/** The plan without the files in `held`: a file that is open is neither fetched again nor removed. */
export function withoutHeld(
  plan: DownloadPlan,
  held: ReadonlySet<string>,
): DownloadPlan {
  return {
    fetch: plan.fetch.filter(({ fileId }) => !held.has(fileId)),
    remove: plan.remove.filter((fileId) => !held.has(fileId)),
  };
}

/** What the automatic pass fetches and removes for `userId`. */
export function planAutomaticDownloads(
  db: LocalDb,
  userId: string,
  device: { opensPdf: boolean },
): DownloadPlan {
  const files = db.select().from(bookFile).all();
  const rows = db.select().from(download).all();
  const reachedAt = new Map(
    db
      .select()
      .from(readingPosition)
      .all()
      .map((position) => [position.fileId, position.reachedAt]),
  );
  const declinedBooks = new Set(
    rows.filter((row) => row.how === "declined").map((row) => row.bookId),
  );
  const downloaded = new Set(rows.map((row) => row.fileId));

  const beingRead = [
    ...new Set(listCurrent(db, userId).items.map((item) => item.book.id)),
  ];
  const beingReadSet = new Set(beingRead);
  const fileToKeep = (bookId: string) => {
    const ofBook = files.filter((file) => file.bookId === bookId);
    return (
      chooseToOpen(ofBook, reachedAt, device) ??
      ofBook.find((file) => file.format === "pdf")
    );
  };

  const fileIds = new Set(files.map((file) => file.id));
  const remove = rows
    .filter(
      (row) =>
        !fileIds.has(row.fileId) ||
        (row.how !== "hand" && !beingReadSet.has(row.bookId)),
    )
    .map((row) => row.fileId)
    .sort();

  const fresh: PlannedDownload[] = [];
  for (const bookId of beingRead) {
    if (declinedBooks.has(bookId)) continue;
    const file = fileToKeep(bookId);
    if (!file || downloaded.has(file.id)) continue;
    fresh.push({
      fileId: file.id,
      bookId: file.bookId,
      format: file.format,
      size: file.size,
      how: "auto",
    });
  }

  const serverFiles = new Map(files.map((file) => [file.id, file]));
  const replaced: PlannedDownload[] = [];
  for (const row of rows) {
    const file = serverFiles.get(row.fileId);
    if (!file || row.how === "declined" || remove.includes(row.fileId))
      continue;
    if (file.size === row.size) continue;
    replaced.push({
      fileId: row.fileId,
      bookId: row.bookId,
      format: row.format,
      size: file.size,
      how: row.how,
    });
  }
  replaced.sort((a, b) => (a.fileId < b.fileId ? -1 : 1));

  return { fetch: [...fresh, ...replaced], remove };
}

/** A track of an audiobook as the device stores it: `<position>.<ext>`. */
type TrackFile = { position: number; size: number; ext: string };

/** The tracks whose file in the audiobook's folder is missing or has another size. */
export function tracksToFetch<Track extends TrackFile>(
  tracks: readonly Track[],
  onDisk: readonly { name: string; size: number }[],
) {
  const sizes = new Map(onDisk.map(({ name, size }) => [name, size]));
  return tracks.filter(
    ({ position, ext, size }) => sizes.get(`${position}.${ext}`) !== size,
  );
}
