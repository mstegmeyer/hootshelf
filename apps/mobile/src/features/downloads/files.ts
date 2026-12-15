import { Directory, File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { createApi } from "../../data/api.ts";
import { getAudiobook } from "../../data/audiobooks.ts";
import {
  classifyDownloadError,
  type DiskTrackEntry,
  type DownloadTarget,
  type DownloadWay,
  declineAllDownloads,
  declineDownload,
  downloadedFileNames,
  extraTrackFiles,
  findBookFileSha256,
  findDownload,
  forgetDownload,
  keptAudiobookPartNames,
  pruneMissingDownloads,
  recordDownload,
  tracksToFetch,
} from "../../data/downloads.ts";
import { localDb } from "../../local-db.ts";
import { excludeFromBackup } from "./backup";

export type DownloadResult =
  | "downloaded"
  | "cancelled"
  | "unreachable"
  | "refused";

type Transfer = {
  file: DownloadTarget;
  part: string;
  controller: AbortController;
  how: DownloadWay;
  progress: number;
  done: Promise<DownloadResult>;
};

const folder = new Directory(Paths.document, "downloads");
let folderReady = false;
let swept = false;
let generation = 0;
let partCount = 0;
const transfers = new Map<string, Transfer>();
const listeners = new Set<() => void>();

function notify() {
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
 * `download` rows whose expected file or audiobook tracks are missing on disk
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
    const files = new Set(
      entries
        .filter((entry): entry is File => entry instanceof File)
        .map((entry) => entry.name),
    );
    const dirs = new Map(
      entries
        .filter((entry): entry is Directory => entry instanceof Directory)
        .map((entry) => [entry.name, entry]),
    );
    pruneMissingDownloads(localDb, {
      hasFile: (name) => files.has(name),
      audiobookTracks: (fileId) => {
        const dir = dirs.get(fileId);
        if (!dir) return null;
        return new Set(
          dir
            .list()
            .filter((entry): entry is File => entry instanceof File)
            .map((entry) => entry.name),
        );
      },
    });
    const keep = downloadedFileNames(localDb);
    for (const name of keptAudiobookPartNames(localDb, userId, {
      opensPdf: process.env.EXPO_OS === "ios",
    })) {
      if (dirs.has(name)) keep.add(name);
    }
    for (const { part } of transfers.values()) keep.add(part);
    for (const entry of entries) {
      if (!keep.has(entry.name)) deleteIfThere(entry);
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

/** The address of a downloaded audiobook's track file, or null when the audiobook or the track is not on the device. */
export function trackUri(
  fileId: string,
  track: { position: number; ext: string },
): string | null {
  prepareFolder();
  const row = findDownload(localDb, fileId);
  if (row === null || row.how === "declined" || row.format !== "audio") {
    return null;
  }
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
  transfer.controller.abort();
  if (findDownload(localDb, fileId) === null) {
    declineDownload(localDb, transfer.file);
  }
}

const held = new Map<string, number>();

/** Marks a file as open in the reader until the returned function is called; the automatic pass leaves it alone. */
export function holdFile(fileId: string): () => void {
  held.set(fileId, (held.get(fileId) ?? 0) + 1);
  return () => {
    const count = (held.get(fileId) ?? 1) - 1;
    if (count > 0) held.set(fileId, count);
    else held.delete(fileId);
  };
}

export function heldFiles(): ReadonlySet<string> {
  return new Set(held.keys());
}

export function downloadsGeneration() {
  return generation;
}

/** Joins a running transfer of the file, which a "hand" request turns into a hand download. */
export async function fetchFile(
  file: DownloadTarget,
  how: DownloadWay,
  server: string,
  token: string,
  onUnauthorized: () => void = () => {},
): Promise<DownloadResult> {
  let running = transfers.get(file.fileId);
  // An aborted transfer that has not settled yet is not joined: its answer would be "cancelled".
  while (running?.controller.signal.aborted) {
    await running.done;
    running = transfers.get(file.fileId);
  }
  if (running) {
    if (how === "hand") running.how = "hand";
    return running.done;
  }
  // The person may have tapped Download and then Cancel while the pass checked the network.
  if (
    how === "auto" &&
    findDownload(localDb, file.fileId)?.how === "declined"
  ) {
    return "cancelled";
  }
  const transfer: Transfer = {
    file,
    // Its own part, so that a late cleanup of an aborted transfer cannot delete this one's.
    // An audiobook's part folder keeps its name, so that a retry finds the tracks already fetched.
    part:
      file.format === "audio"
        ? `${file.fileId}.part`
        : `${file.fileId}.${file.format}.${++partCount}.part`,
    controller: new AbortController(),
    how,
    progress: 0,
    done: Promise.resolve("cancelled"),
  };
  transfers.set(file.fileId, transfer);
  notify();
  const run = file.format === "audio" ? transferAudiobook : transferFile;
  transfer.done = run(file, transfer, server, token, onUnauthorized).finally(
    () => {
      if (transfers.get(file.fileId) === transfer)
        transfers.delete(file.fileId);
      notify();
    },
  );
  return transfer.done;
}

async function transferFile(
  file: DownloadTarget,
  transfer: Transfer,
  server: string,
  token: string,
  onUnauthorized: () => void,
): Promise<DownloadResult> {
  const started = generation;
  const expectedSha256 =
    file.sha256 ?? findBookFileSha256(localDb, file.fileId);
  let part: File | undefined;
  try {
    prepareFolder();
    const final = fileOf(file.fileId, file.format);
    part = new File(folder, transfer.part);
    await File.downloadFileAsync(
      createApi(server, token)
        .files[":fileId"].$url({ param: { fileId: file.fileId } })
        .toString(),
      part,
      {
        headers: { Authorization: `Bearer ${token}` },
        idempotent: true,
        signal: transfer.controller.signal,
        onProgress: ({ bytesWritten, totalBytes }) => {
          const total = totalBytes > 0 ? totalBytes : file.size;
          const progress =
            total > 0
              ? Math.min(1, Math.round((bytesWritten / total) * 100) / 100)
              : 0;
          if (progress === transfer.progress) return;
          transfer.progress = progress;
          notify();
        },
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
    return classifyDownloadError(error, onUnauthorized);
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

/** An audiobook: one track at a time into the part folder, each through its own part file; the folder takes its place and the row is written when every track is there. */
async function transferAudiobook(
  file: DownloadTarget,
  transfer: Transfer,
  server: string,
  token: string,
  onUnauthorized: () => void,
): Promise<DownloadResult> {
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
    let received =
      audiobook.tracks.reduce((sum, { size }) => sum + size, 0) -
      missing.reduce((sum, { size }) => sum + size, 0);
    const report = (bytes: number) => {
      const progress =
        total > 0 ? Math.min(1, Math.round((bytes / total) * 100) / 100) : 0;
      if (progress === transfer.progress) return;
      transfer.progress = progress;
      notify();
    };
    report(received);
    for (const track of missing) {
      const name = `${track.position}.${track.ext}`;
      const part = new File(partFolder, `${name}.part`);
      const before = received;
      await File.downloadFileAsync(
        createApi(server, token)
          .files[":fileId"].tracks[":position"].$url({
            param: { fileId: file.fileId, position: String(track.position) },
          })
          .toString(),
        part,
        {
          headers: { Authorization: `Bearer ${token}` },
          idempotent: true,
          signal: transfer.controller.signal,
          onProgress: ({ bytesWritten }) => report(before + bytesWritten),
        },
      );
      if (generation !== started || transfer.controller.signal.aborted) {
        return "cancelled";
      }
      part.moveSync(new File(partFolder, name), { overwrite: true });
      received += track.size;
      report(received);
    }
    const entries = partFolder.list();
    const incomplete = tracksToFetch(
      audiobook.tracks,
      await entriesWithHashes(entries),
    );
    if (incomplete.length > 0) return "refused";
    // An open player keeps its copy; the next pass after it closed renames the part folder into place.
    if (held.has(file.fileId)) {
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
    if (transfer.controller.signal.aborted) return "cancelled";
    const outcome = classifyDownloadError(error, onUnauthorized);
    // A lost connection or expired session keeps the tracks fetched so far for the next try.
    deletePart = outcome === "refused";
    return outcome;
  } finally {
    if (deletePart) deleteIfThere(partFolder);
  }
}

/** By the person: deletes the file, or stops its transfer, and declines it. */
export function removeDownload(fileId: string) {
  const row = findDownload(localDb, fileId);
  const transfer = transfers.get(fileId);
  transfer?.controller.abort();
  if (row) deleteIfThere(copyOf(fileId, row.format));
  if (!transfer && row?.format === "audio") {
    deleteIfThere(new Directory(folder, `${fileId}.part`));
  }
  const target = transfer?.file ?? row;
  if (target) declineDownload(localDb, target);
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
  for (const { controller } of transfers.values()) controller.abort();
  deleteIfThere(folder);
  deleteIfThere(new Directory(Paths.document, "ebooks"));
  folderReady = false;
}

export function removeAllDownloads() {
  for (const { file } of transfers.values()) declineDownload(localDb, file);
  discardFolder();
  declineAllDownloads(localDb);
}

/** Signing out: stops every download and deletes the folder. The table goes with the copy. */
export function clearDownloads() {
  discardFolder();
}
