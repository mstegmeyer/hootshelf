import { Directory, File, Paths } from "expo-file-system";
import { t } from "i18next";
import { useSyncExternalStore } from "react";
import { createApi } from "../../data/api.ts";
import { getAudiobook } from "../../data/audiobooks.ts";
import {
  bookTitle,
  bytesInPlace,
  classifyDownloadError,
  type DiskTrackEntry,
  type DownloadTarget,
  declineAllDownloads,
  declineDownload,
  decodeJobMeta,
  downloadedFileNames,
  earlierDownload,
  encodeJobMeta,
  extraTrackFiles,
  findBookFileSha256,
  findDownload,
  forgetDownload,
  isDownloaded,
  keptAudiobookPartNames,
  mobileDataAllowed,
  namesOnDisk,
  pruneMissingDownloads,
  recordDownload,
  sweepDeletions,
  type TransferWay,
  tracksToFetch,
  transferProgress,
} from "../../data/downloads.ts";
import { localDb } from "../../local-db.ts";
import {
  backgroundJobs,
  cancelAllBackgroundJobs,
  cancelBackgroundJob,
  downloadInBackground,
  type Piece,
  setBackgroundJobMeta,
} from "./background.ts";
import { excludeFromBackup } from "./backup";

export type DownloadResult =
  "downloaded" | "cancelled" | "unreachable" | "refused";

/** "unauthorized": the server does not know the token that the download sent. */
type TransferResult = DownloadResult | "unauthorized";

type Transfer = {
  file: DownloadTarget;
  part: string;
  controller: AbortController;
  how: TransferWay;
  /** Set when it stops only to start again, so that the tracks fetched so far stay. */
  again: boolean;
  progress: number;
  done: Promise<TransferResult>;
};

const folder = new Directory(Paths.document, "downloads");
/** For an e-book shared without being downloaded; only the last one is kept. */
export const shareDirectory = new Directory(Paths.cache, "downloads");
let folderReady = false;
let swept = false;
let generation = 0;
let partCount = 0;
const transfers = new Map<string, Transfer>();
const listeners = new Set<() => void>();

export type RunningTransfer = {
  fileId: string;
  title: string;
  /** 0 to 1. */
  progress: number;
};

let running: RunningTransfer[] = [];

function notify() {
  running = [...transfers.values()]
    .filter(({ controller, again }) => again || !controller.signal.aborted)
    .map(({ file, progress }) => ({
      fileId: file.fileId,
      title: bookTitle(localDb, file.bookId) ?? "",
      progress,
    }));
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** One-time migration from the legacy `Documents/ebooks/` folder to `Documents/downloads/`. */
function migrateLegacyFolder() {
  try {
    const legacy = new Directory(Paths.document, "ebooks");
    if (!legacy.exists) return;
    if (!folder.exists) {
      legacy.rename("downloads");
      return;
    }
    for (const entry of legacy.list()) {
      const target =
        entry instanceof Directory
          ? new Directory(folder, entry.name)
          : new File(folder, entry.name);
      if (!target.exists) entry.moveSync(target);
    }
    deleteIfThere(legacy);
  } catch {
    // Left for the next launch.
  }
}

function prepareFolder() {
  if (folderReady && folder.exists) return;
  migrateLegacyFolder();
  folder.create({ idempotent: true, intermediates: true });
  excludeFromBackup(folder.uri);
  folderReady = true;
}

/** Ensures the downloads folder is migrated, excluded from backups, and reconciled with SQLite once per launch. */
export function prepareDownloads(userId: string) {
  prepareFolder();
  sweepFolder(userId);
}

/**
 * Once per launch: reconciles SQLite and disk in both directions. Removes
 * `download` rows whose expected file or audiobook folder is missing on disk
 * (such as after a device restore), and deletes unknown disk entries (such as
 * a part left after a crash). A running transfer's part and `<fileId>.part`
 * folders for audiobooks still wanted on the device stay so the next pass can
 * continue.
 */
function sweepFolder(userId: string) {
  if (swept) return;
  swept = true;
  try {
    const entries = folder.list();
    const { files, folders } = namesOnDisk(
      entries.map((entry) => ({
        name: entry.name,
        isFolder: entry instanceof Directory,
      })),
    );
    pruneMissingDownloads(localDb, {
      hasFile: (name) => files.has(name),
      hasFolder: (name) => folders.has(name),
    });
    const doomed = new Set(
      sweepDeletions(
        entries.map((entry) => entry.name),
        {
          downloaded: downloadedFileNames(localDb),
          audiobookParts: keptAudiobookPartNames(localDb, userId),
          transferParts: [
            ...[...transfers.values()].map(({ part }) => part),
            // Still running under the system's care, or finished while the app was ended.
            // Android writes a piece beside its part until it is whole.
            ...backgroundJobs().flatMap(({ meta }) => {
              const part = decodeJobMeta(meta)?.part;
              return part ? [part, `${part}.download`] : [];
            }),
          ],
        },
      ),
    );
    for (const entry of entries) {
      if (doomed.has(entry.name)) deleteIfThere(entry);
    }
  } catch {
    // Left for the next launch.
  }
}

const fileOf = (fileId: string, format: string) =>
  new File(folder, `${fileId}.${format}`);

/** An e-book is a file `<fileId>.<format>`; an audiobook is a folder `<fileId>` of `<position>.<ext>` track files. */
const copyOf = (fileId: string, format: string) =>
  format === "audio" ? new Directory(folder, fileId) : fileOf(fileId, format);

function deleteIfThere(entry: File | Directory) {
  try {
    if (entry.exists) entry.delete();
  } catch {
    // Whatever cannot be reached is left for the next removal.
  }
}

/** The downloaded file's address on the device, or null when it is not there. */
export function downloadedFileUri(fileId: string): string | null {
  prepareFolder();
  const row = findDownload(localDb, fileId);
  if (row === null || row.how === "declined") return null;
  const copy = copyOf(fileId, row.format);
  return copy.exists ? copy.uri : null;
}

/** The address of a track file in an audiobook's folder, or null when it is not there; `trackSource` says whether the audiobook is complete. */
export function trackUri(
  fileId: string,
  track: { position: number; ext: string },
): string | null {
  prepareFolder();
  const file = new File(
    new Directory(folder, fileId),
    `${track.position}.${track.ext}`,
  );
  return file.exists ? file.uri : null;
}

/** How far the file's download is, 0 to 1, or null when none runs. */
export function useDownloadProgress(fileId: string): number | null {
  return useSyncExternalStore(
    subscribe,
    () => transfers.get(fileId)?.progress ?? null,
  );
}

/** The downloads that run, in the order they started. */
export function useTransfers(): RunningTransfer[] {
  return useSyncExternalStore(subscribe, () => running);
}

export function isTransferring(fileId: string) {
  return transfers.has(fileId);
}

/**
 * By the person: stops the transfer. A file that is not on the device is
 * declined, so that it is not fetched by itself again while it is being read;
 * a copy on the device stays, whatever the transfer was for.
 */
export function cancelDownload(fileId: string) {
  const transfer = transfers.get(fileId);
  if (!transfer) return;
  stop(transfer);
  // Also one of an earlier launch that the transfer has not taken up yet.
  cancelBackgroundJob(fileId);
  if (findDownload(localDb, fileId) === null) {
    declineDownload(localDb, transfer.file);
  }
  notify();
}

const held = new Map<string, number>();
/** What the person has removed while that can still be undone. */
const leaving = new Set<string>();

/** Marks a file as open in the reader or the player until the returned function is called; the automatic pass leaves its copy alone. */
export function holdFile(fileId: string): () => void {
  leaving.delete(fileId);
  held.set(fileId, (held.get(fileId) ?? 0) + 1);
  return () => {
    const count = (held.get(fileId) ?? 1) - 1;
    if (count > 0) held.set(fileId, count);
    else held.delete(fileId);
  };
}

/** The open files with a copy on the device: one that streams has none to keep, and its download may land. */
export function heldFiles(): ReadonlySet<string> {
  return new Set([...held.keys()].filter((id) => isDownloaded(localDb, id)));
}

export function downloadsGeneration() {
  return generation;
}

function stop(transfer: Transfer) {
  transfer.again = false;
  transfer.controller.abort();
}

/** The system cannot change whether a running download may use mobile data. */
function startAgain(transfer: Transfer) {
  if (transfer.controller.signal.aborted) return;
  transfer.again = true;
  transfer.controller.abort();
}

/** After the setting for mobile data changed: the transfers it counts for go on as it says now. */
export function applyMobileData() {
  for (const transfer of transfers.values()) {
    if (transfer.how !== "hand") startAgain(transfer);
  }
}

/**
 * Joins a running transfer of the file, which a "hand" request turns into a
 * hand download; one waiting for Wi-Fi starts again with mobile data. A
 * "listen" request turns an automatic one into one that stays. Takes up
 * a background download of an earlier launch, which writes the file it was
 * started for under its own name.
 */
export async function fetchFile(
  file: DownloadTarget,
  how: TransferWay,
  server: string,
  token: string,
): Promise<TransferResult> {
  if (how !== "auto") leaving.delete(file.fileId);
  let running = transfers.get(file.fileId);
  // A stopped transfer that has not settled yet is not joined: its answer would be "cancelled".
  while (running?.controller.signal.aborted && !running.again) {
    await running.done;
    running = transfers.get(file.fileId);
  }
  if (running) {
    if (running.how !== how && running.how !== "hand" && how !== "auto") {
      running.how = how;
      if (how === "listen" || mobileDataAllowed(localDb)) {
        setBackgroundJobMeta(file.fileId, jobMeta(running));
      } else {
        startAgain(running);
      }
    }
    return running.done;
  }
  // The person may have tapped Download and then Cancel while the pass checked the network.
  if (
    how !== "hand" &&
    findDownload(localDb, file.fileId)?.how === "declined"
  ) {
    return "cancelled";
  }
  const earlier = earlierDownload(backgroundJobs(), file.fileId);
  const target = earlier?.target ?? file;
  const transfer: Transfer = {
    file: target,
    // Its own part, so that a late cleanup of an aborted transfer cannot delete this one's.
    // An audiobook's part folder keeps its name, so that a retry finds the tracks already fetched.
    part:
      earlier?.part ??
      (file.format === "audio"
        ? `${file.fileId}.part`
        : `${file.fileId}.${file.format}.${Date.now()}-${++partCount}.part`),
    controller: new AbortController(),
    how,
    again: false,
    progress: 0,
    done: Promise.resolve("cancelled"),
  };
  transfers.set(file.fileId, transfer);
  notify();
  transfer.done = run(transfer, server, token).finally(() => {
    if (transfers.get(file.fileId) === transfer) transfers.delete(file.fileId);
    notify();
  });
  return transfer.done;
}

async function run(transfer: Transfer, server: string, token: string) {
  const { file } = transfer;
  const attempt = file.format === "audio" ? transferAudiobook : transferFile;
  for (;;) {
    const result = await attempt(file, transfer, server, token);
    if (!transfer.again) return result;
    transfer.again = false;
    transfer.controller = new AbortController();
  }
}

const jobMeta = ({ file, how, part }: Transfer) =>
  encodeJobMeta({ target: file, how, part });

/** Hands the pieces to the system, which goes on while the app is in the background. */
function fetchPieces(
  file: DownloadTarget,
  transfer: Transfer,
  token: string,
  pieces: Piece[],
  onProgress: (bytesWritten: number) => void,
) {
  const title = bookTitle(localDb, file.bookId);
  return downloadInBackground(file.fileId, pieces, {
    headers: { Authorization: `Bearer ${token}` },
    // Otherwise it waits for Wi-Fi.
    cellular: transfer.how === "hand" || mobileDataAllowed(localDb),
    title: title
      ? t("downloads:notification", { title })
      : t("downloads:notificationUntitled"),
    channel: t("downloads:title"),
    meta: jobMeta(transfer),
    signal: transfer.controller.signal,
    onProgress,
  });
}

async function transferFile(
  file: DownloadTarget,
  transfer: Transfer,
  server: string,
  token: string,
): Promise<TransferResult> {
  const started = generation;
  const expectedSha256 =
    file.sha256 ?? findBookFileSha256(localDb, file.fileId);
  let part: File | undefined;
  try {
    prepareFolder();
    const final = fileOf(file.fileId, file.format);
    part = new File(folder, transfer.part);
    // A part is only ever there whole: one finished while the app was ended.
    await fetchPieces(
      file,
      transfer,
      token,
      part.exists
        ? []
        : [
            {
              url: createApi(server, token)
                .files[":fileId"].$url({ param: { fileId: file.fileId } })
                .toString(),
              destination: part.uri,
              size: file.size,
            },
          ],
      (bytesWritten) => {
        const progress = transferProgress(bytesWritten, file.size);
        if (progress === transfer.progress) return;
        transfer.progress = progress;
        notify();
      },
    );
    if (generation !== started || transfer.controller.signal.aborted) {
      deleteIfThere(part);
      return "cancelled";
    }
    // An open reader keeps its copy; the next pass after it closed fetches again.
    if (held.has(file.fileId)) {
      deleteIfThere(part);
      return "cancelled";
    }
    // The old copy stays readable until this moment.
    part.moveSync(final, { overwrite: true });
    recordDownload(localDb, {
      ...file,
      size: final.size ?? file.size,
      sha256: expectedSha256,
      how: transfer.how,
    });
    return "downloaded";
  } catch (error) {
    if (part) deleteIfThere(part);
    if (transfer.controller.signal.aborted) return "cancelled";
    return classifyDownloadError(error);
  }
}

async function entriesWithHashes(
  entries: (File | Directory)[],
): Promise<DiskTrackEntry[]> {
  const files = entries.filter((entry): entry is File => entry instanceof File);
  return Promise.all(
    files.map(async (entry) => ({
      name: entry.name,
      size: entry.size,
      sha256: await entry.digest("SHA-256").catch(() => null),
    })),
  );
}

/** An audiobook: the missing tracks into the part folder, each written whole; the folder takes its place and the row is written when every track is there. */
async function transferAudiobook(
  file: DownloadTarget,
  transfer: Transfer,
  server: string,
  token: string,
): Promise<TransferResult> {
  const started = generation;
  const audiobook = getAudiobook(localDb, file.fileId);
  if (!audiobook) return "refused";
  const partFolder = new Directory(folder, transfer.part);
  let deletePart = true;
  try {
    prepareFolder();
    partFolder.create({ idempotent: true, intermediates: true });
    const missing = tracksToFetch(
      audiobook.tracks,
      await entriesWithHashes(partFolder.list()),
    );
    const total = audiobook.size > 0 ? audiobook.size : file.size;
    const received = bytesInPlace(audiobook.tracks, missing);
    const report = (bytes: number) => {
      const progress = transferProgress(bytes, total);
      if (progress === transfer.progress) return;
      transfer.progress = progress;
      notify();
    };
    report(received);
    const api = createApi(server, token);
    await fetchPieces(
      file,
      transfer,
      token,
      missing.map((track) => ({
        url: api.files[":fileId"].tracks[":position"]
          .$url({
            param: { fileId: file.fileId, position: String(track.position) },
          })
          .toString(),
        destination: new File(partFolder, `${track.position}.${track.ext}`).uri,
        size: track.size,
      })),
      (bytesWritten) => report(received + bytesWritten),
    );
    if (generation !== started || transfer.controller.signal.aborted) {
      deletePart = !transfer.again;
      return "cancelled";
    }
    const entries = partFolder.list();
    const incomplete = tracksToFetch(
      audiobook.tracks,
      await entriesWithHashes(entries),
    );
    if (generation !== started || transfer.controller.signal.aborted) {
      deletePart = !transfer.again;
      return "cancelled";
    }
    if (incomplete.length > 0) return "refused";
    // An open player keeps its copy; the next pass after it closed renames the part folder into place.
    if (heldFiles().has(file.fileId)) {
      deletePart = false;
      return "cancelled";
    }
    const stale = new Set(
      extraTrackFiles(
        audiobook.tracks,
        entries.map((entry) => entry.name),
      ),
    );
    for (const entry of entries) {
      if (stale.has(entry.name)) deleteIfThere(entry);
    }
    const final = new Directory(folder, file.fileId);
    deleteIfThere(final);
    deletePart = false;
    partFolder.rename(file.fileId);
    recordDownload(localDb, {
      ...file,
      size: file.size,
      sha256: audiobook.sha256,
      how: transfer.how,
    });
    return "downloaded";
  } catch (error) {
    if (transfer.controller.signal.aborted) {
      deletePart = !transfer.again;
      return "cancelled";
    }
    const outcome = classifyDownloadError(error);
    // A lost connection or expired session keeps the tracks fetched so far for the next try.
    deletePart = outcome === "refused";
    return outcome;
  } finally {
    if (deletePart) deleteIfThere(partFolder);
  }
}

/** By the person: deletes the file, or stops its transfer, and declines it. */
export function removeDownload(fileId: string) {
  leaving.delete(fileId);
  const row = findDownload(localDb, fileId);
  const transfer = transfers.get(fileId);
  if (transfer) stop(transfer);
  cancelBackgroundJob(fileId);
  if (row) deleteIfThere(copyOf(fileId, row.format));
  if (!transfer && row?.format === "audio") {
    deleteIfThere(new Directory(folder, `${fileId}.part`));
  }
  const target = transfer?.file ?? row;
  if (target) declineDownload(localDb, target);
}

/**
 * By the person, who can still undo it: the returned function removes the
 * file, unless it was opened or asked for again since.
 */
export function removeLater(fileId: string): () => void {
  leaving.add(fileId);
  return () => {
    if (leaving.has(fileId)) removeDownload(fileId);
  };
}

/** For the automatic pass: deletes the file and forgets it; does nothing while it transfers. */
export function dropDownload(fileId: string) {
  if (transfers.has(fileId)) return;
  const row = findDownload(localDb, fileId);
  if (row) deleteIfThere(copyOf(fileId, row.format));
  if (row?.format === "audio") {
    deleteIfThere(new Directory(folder, `${fileId}.part`));
  }
  forgetDownload(localDb, fileId);
}

function discardFolder() {
  generation++;
  leaving.clear();
  for (const transfer of transfers.values()) stop(transfer);
  cancelAllBackgroundJobs();
  deleteIfThere(folder);
  deleteIfThere(new Directory(Paths.document, "ebooks"));
  folderReady = false;
}

export function removeAllDownloads() {
  for (const { file } of transfers.values()) declineDownload(localDb, file);
  discardFolder();
  declineAllDownloads(localDb);
}

/** Signing out: stops every download and deletes the folders. The table goes with the copy. */
export function clearDownloads() {
  discardFolder();
  deleteIfThere(shareDirectory);
}

/**
 * Downloads the system ran on with while the app was ended or before it was
 * restarted, to take up again with `fetchFile`; those not wanted any more are
 * cancelled.
 */
export function backgroundJobsToResume() {
  const jobs = [];
  const left = backgroundJobs();
  for (const { id } of left) {
    if (transfers.has(id)) continue;
    const job = earlierDownload(left, id);
    if (
      job === null ||
      (job.how !== "hand" && findDownload(localDb, id)?.how === "declined")
    ) {
      cancelBackgroundJob(id);
      continue;
    }
    jobs.push(job);
  }
  return jobs;
}
