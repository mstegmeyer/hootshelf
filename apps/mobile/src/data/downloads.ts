import { asc, eq, inArray } from "drizzle-orm";
import { coverUrls } from "./library.ts";
import { listCurrent } from "./reading.ts";
import { isTransient } from "./run-slot.ts";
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
/** How a file on its way was asked for. "listen": it keeps to the network of the automatic downloads and counts as one by hand once it is here. */
export type TransferWay = DownloadWay | "listen";
/** A library file as the device fetches it; `size` and `sha256` are the server's. */
export type DownloadTarget = {
  fileId: string;
  bookId: string;
  format: FileFormat;
  size: number;
  sha256?: string | null;
};
export type PlannedDownload = DownloadTarget & { how: DownloadWay };
export type DownloadPlan = { fetch: PlannedDownload[]; remove: string[] };
/** A file on the device; `size` is its bytes there. */
export type DownloadItem = DownloadTarget & {
  title: string;
  how: DownloadWay;
  thumbnailUrl: string | null;
};

const MOBILE_DATA = "mobileData";

/** Notes a file now on the device; `size` is its bytes there. "hand" wins over "auto". */
export function recordDownload(
  db: LocalDb,
  file: DownloadTarget & { how: TransferWay },
  now = Date.now(),
) {
  const how: DownloadWay =
    file.how !== "auto" || findDownload(db, file.fileId)?.how === "hand"
      ? "hand"
      : "auto";
  const row = {
    bookId: file.bookId,
    format: file.format,
    how,
    size: file.size,
    sha256: file.sha256 ?? null,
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
    sha256: null,
    downloadedAt: now,
  };
  db.insert(download)
    .values({ fileId: file.fileId, ...row })
    .onConflictDoUpdate({ target: download.fileId, set: row })
    .run();
  dataChanged();
}

export function declineAllDownloads(db: LocalDb) {
  db.update(download).set({ how: "declined", size: 0, sha256: null }).run();
  dataChanged();
}

export function forgetDownload(db: LocalDb, fileId: string) {
  db.delete(download).where(eq(download.fileId, fileId)).run();
  dataChanged();
}

export function findBookFileSha256(db: LocalDb, fileId: string) {
  return (
    db
      .select({ sha256: bookFile.sha256 })
      .from(bookFile)
      .where(eq(bookFile.id, fileId))
      .get()?.sha256 ?? null
  );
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

export const downloadedAudiobooks = (db: LocalDb) =>
  db
    .select()
    .from(download)
    .all()
    .filter((row) => row.format === "audio" && row.how !== "declined")
    .map((row) => row.fileId);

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

/**
 * The `<fileId>.part` folder names the launch sweep keeps: audiobooks that are
 * still in the local copy and wanted on the device (either a fresh automatic
 * download or an update to a downloaded copy), so that the next pass continues
 * from the tracks already on disk.
 */
export function keptAudiobookPartNames(
  db: LocalDb,
  userId: string,
): Set<string> {
  const { fetch } = planAutomaticDownloads(db, userId);
  return new Set(
    fetch
      .filter((file) => file.format === "audio")
      .map((file) => `${file.fileId}.part`),
  );
}

/** The files on the device by book title. */
export function listDownloads(db: LocalDb): DownloadItem[] {
  return db
    .select({
      fileId: download.fileId,
      bookId: download.bookId,
      format: download.format,
      size: download.size,
      title: book.title,
      how: download.how,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(download)
    .innerJoin(book, eq(book.id, download.bookId))
    .orderBy(asc(book.foldedTitle), asc(download.format))
    .all()
    .flatMap(({ how, coverPath, coverTone, ...row }) =>
      how === "declined"
        ? []
        : [
            {
              ...row,
              how,
              thumbnailUrl: coverUrls(row.bookId, coverPath, coverTone)
                .thumbnailUrl,
            },
          ],
    );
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
export function opensHere(file: { format: FileFormat; isProtected: boolean }) {
  return file.format !== "epub" || !file.isProtected;
}

type FileRow = typeof bookFile.$inferSelect;

function chooseToOpen(ofBook: FileRow[], reachedAt: Map<string, number>) {
  const openable = ofBook.filter(opensHere);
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

function filesOf(db: LocalDb, bookId: string) {
  return db.select().from(bookFile).where(eq(bookFile.bookId, bookId)).all();
}

function reachedTimes(db: LocalDb) {
  return new Map(
    db
      .select()
      .from(readingPosition)
      .all()
      .map((position) => [position.fileId, position.reachedAt]),
  );
}

/** The file "Continue" opens: the one read last among those that open here, else the EPUB, the PDF, the audiobook; null when none opens. */
export function fileToOpen(db: LocalDb, bookId: string): DownloadTarget | null {
  const file = chooseToOpen(filesOf(db, bookId), reachedTimes(db));
  return file
    ? {
        fileId: file.id,
        bookId: file.bookId,
        format: file.format,
        size: file.size,
        sha256: file.sha256,
      }
    : null;
}

/** The e-book file that the book page's "Read" opens: the one `fileToOpen` would pick among the e-books. */
export function ebookToOpen(db: LocalDb, bookId: string): string | null {
  const ebooks = filesOf(db, bookId).filter((file) => file.format !== "audio");
  return chooseToOpen(ebooks, reachedTimes(db))?.id ?? null;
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
      chooseToOpen(ofBook, reachedAt) ??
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
      sha256: file.sha256,
      how: "auto",
    });
  }

  const serverFiles = new Map(files.map((file) => [file.id, file]));
  const replaced: PlannedDownload[] = [];
  for (const row of rows) {
    const file = serverFiles.get(row.fileId);
    if (!file || row.how === "declined" || remove.includes(row.fileId))
      continue;
    const unchanged =
      row.sha256 != null && file.sha256 != null
        ? file.sha256 === row.sha256
        : file.size === row.size;
    if (unchanged) continue;
    replaced.push({
      fileId: row.fileId,
      bookId: row.bookId,
      format: row.format,
      size: file.size,
      sha256: file.sha256,
      how: row.how,
    });
  }
  replaced.sort((a, b) => (a.fileId < b.fileId ? -1 : 1));

  return { fetch: [...fresh, ...replaced], remove };
}

/** A track of an audiobook as the device stores it: `<position>.<ext>`. */
type TrackFile = {
  position: number;
  size: number;
  ext: string;
  sha256?: string | null;
};

export type DiskTrackEntry = {
  name: string;
  size: number;
  sha256?: string | null;
};

/** The tracks whose file in the audiobook's folder is missing or differs in content hash (or size when no hash is known). */
export function tracksToFetch<Track extends TrackFile>(
  tracks: readonly Track[],
  onDisk: readonly DiskTrackEntry[],
) {
  const entries = new Map(onDisk.map((entry) => [entry.name, entry]));
  return tracks.filter(({ position, ext, size, sha256 }) => {
    const entry = entries.get(`${position}.${ext}`);
    if (!entry) return true;
    if (sha256 != null && entry.sha256 != null) {
      return entry.sha256 !== sha256;
    }
    return entry.size !== size;
  });
}

/** Entry names in an audiobook's `.part` folder that do not belong to `tracks`. */
export function extraTrackFiles(
  tracks: readonly Pick<TrackFile, "position" | "ext">[],
  entryNames: readonly string[],
): string[] {
  const expected = new Set(
    tracks.map(({ position, ext }) => `${position}.${ext}`),
  );
  return entryNames.filter((name) => !expected.has(name));
}

/** What is in the downloads folder, by name: files and folders apart. */
export function namesOnDisk(
  entries: readonly { name: string; isFolder: boolean }[],
) {
  return {
    files: new Set(entries.filter((e) => !e.isFolder).map((e) => e.name)),
    folders: new Set(entries.filter((e) => e.isFolder).map((e) => e.name)),
  };
}

/**
 * The entries of the downloads folder the launch sweep deletes: everything
 * that is not a downloaded file, a wanted audiobook's part folder or the part
 * of a running transfer.
 */
export function sweepDeletions(
  entryNames: readonly string[],
  keep: {
    downloaded: ReadonlySet<string>;
    audiobookParts: ReadonlySet<string>;
    transferParts: readonly string[];
  },
): string[] {
  const kept = new Set([
    ...keep.downloaded,
    ...keep.audiobookParts,
    ...keep.transferParts,
  ]);
  return entryNames.filter((name) => !kept.has(name));
}

/** How far a transfer is, 0 to 1 in hundredths; 0 while the total is unknown. */
export function transferProgress(bytes: number, total: number) {
  return total > 0 ? Math.min(1, Math.round((bytes / total) * 100) / 100) : 0;
}

/** The bytes of the tracks already in place, that is those not still to fetch. */
export function bytesInPlace(
  tracks: readonly Pick<TrackFile, "size">[],
  missing: readonly Pick<TrackFile, "size">[],
) {
  const sum = (list: readonly Pick<TrackFile, "size">[]) =>
    list.reduce((total, { size }) => total + size, 0);
  return sum(tracks) - sum(missing);
}

/**
 * Reconciles the `download` table against what is on disk: deletes any
 * non-declined row whose expected file or audiobook folder is missing, and
 * notifies subscribers when at least one row was removed. Returns the removed
 * file ids.
 */
export function pruneMissingDownloads(
  db: LocalDb,
  disk: {
    hasFile: (name: string) => boolean;
    hasFolder: (name: string) => boolean;
  },
): string[] {
  const rows = db
    .select()
    .from(download)
    .all()
    .filter((row) => row.how !== "declined");
  const missing: string[] = [];
  for (const row of rows) {
    const present =
      row.format === "audio"
        ? disk.hasFolder(row.fileId)
        : disk.hasFile(`${row.fileId}.${row.format}`);
    if (!present) missing.push(row.fileId);
  }
  if (missing.length > 0) {
    db.delete(download).where(inArray(download.fileId, missing)).run();
    dataChanged();
  }
  return missing;
}

/**
 * Classifies an error of a background download, whose message holds
 * "status <code>" for an answer the server refused.
 */
export function classifyDownloadError(
  error: unknown,
): "unauthorized" | "refused" | "unreachable" {
  const match = /status (\d+)/.exec(String(error));
  if (!match) return "unreachable";
  const status = Number(match[1]);
  if (status === 401) return "unauthorized";
  return isTransient(status) ? "unreachable" : "refused";
}

/** What a background download keeps so that a later launch can take it up again. */
export type JobMeta = {
  target: DownloadTarget;
  how: TransferWay;
  part: string;
};

export function encodeJobMeta(meta: JobMeta): string {
  return JSON.stringify(meta);
}

/** The job's meta, or null when it is not one this app wrote. */
export function decodeJobMeta(text: string): JobMeta | null {
  try {
    const meta = JSON.parse(text) as Partial<JobMeta> | null;
    const target = meta?.target;
    if (
      typeof target?.fileId !== "string" ||
      typeof target.bookId !== "string" ||
      typeof target.format !== "string" ||
      typeof target.size !== "number" ||
      (meta?.how !== "hand" &&
        meta?.how !== "auto" &&
        meta?.how !== "listen") ||
      typeof meta.part !== "string"
    ) {
      return null;
    }
    return { target, how: meta.how, part: meta.part };
  } catch {
    return null;
  }
}

/** The file's download that an earlier launch left with the system, or null when there is none this app can read. */
export function earlierDownload(
  jobs: readonly { id: string; meta: string }[],
  fileId: string,
): JobMeta | null {
  const job = jobs.find(({ id }) => id === fileId);
  const meta = job ? decodeJobMeta(job.meta) : null;
  return meta?.target.fileId === fileId ? meta : null;
}

/** The book's title, for the download's notification. */
export function bookTitle(db: LocalDb, bookId: string): string | null {
  return (
    db.select({ title: book.title }).from(book).where(eq(book.id, bookId)).get()
      ?.title ?? null
  );
}
