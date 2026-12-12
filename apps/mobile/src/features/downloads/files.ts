import { Directory, File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import {
  type DownloadTarget,
  type DownloadWay,
  declineAllDownloads,
  declineDownload,
  downloadedFileNames,
  findDownload,
  forgetDownload,
  recordDownload,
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

const folder = new Directory(Paths.document, "ebooks");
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

function prepareFolder() {
  if (folderReady && folder.exists) return;
  folder.create({ idempotent: true, intermediates: true });
  excludeFromBackup(folder.uri);
  folderReady = true;
  sweepFolder();
}

/**
 * Once per launch: deletes what the table does not know, such as a part left
 * when the app was killed mid-transfer or a file moved into place just before
 * a crash. A running transfer's part stays.
 */
function sweepFolder() {
  if (swept) return;
  swept = true;
  try {
    const keep = downloadedFileNames(localDb);
    for (const { part } of transfers.values()) keep.add(part);
    for (const entry of folder.list()) {
      if (!keep.has(entry.name)) deleteIfThere(entry);
    }
  } catch {
    // Left for the next launch.
  }
}

const fileOf = (fileId: string, format: string) =>
  new File(folder, `${fileId}.${format}`);

function deleteIfThere(entry: File | Directory) {
  try {
    if (entry.exists) entry.delete();
  } catch {
    // Whatever cannot be reached is left for the next removal.
  }
}

/** The downloaded file's address on the device, or null when it is not there. */
export function downloadedFileUri(fileId: string): string | null {
  const row = findDownload(localDb, fileId);
  if (row === null || row.how === "declined") return null;
  const file = fileOf(fileId, row.format);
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

/** By the person: stops the transfer, and its book is not fetched by itself again while it is being read. */
export function cancelDownload(fileId: string) {
  const transfer = transfers.get(fileId);
  if (!transfer) return;
  transfer.controller.abort();
  // The re-fetch of a replaced file leaves its old copy behind otherwise.
  const row = findDownload(localDb, fileId);
  if (row) deleteIfThere(fileOf(fileId, row.format));
  declineDownload(localDb, transfer.file);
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
    part: `${file.fileId}.${file.format}.${++partCount}.part`,
    controller: new AbortController(),
    how,
    progress: 0,
    done: Promise.resolve("cancelled"),
  };
  transfers.set(file.fileId, transfer);
  notify();
  transfer.done = transferFile(file, transfer, server, token).finally(() => {
    if (transfers.get(file.fileId) === transfer) transfers.delete(file.fileId);
    notify();
  });
  return transfer.done;
}

async function transferFile(
  file: DownloadTarget,
  transfer: Transfer,
  server: string,
  token: string,
): Promise<DownloadResult> {
  const started = generation;
  let part: File | undefined;
  try {
    prepareFolder();
    const final = fileOf(file.fileId, file.format);
    part = new File(folder, transfer.part);
    await File.downloadFileAsync(
      `${server}/api/v1/books/${file.bookId}/files/${file.fileId}`,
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
      how: transfer.how,
    });
    return "downloaded";
  } catch (error) {
    if (part) deleteIfThere(part);
    if (transfer.controller.signal.aborted) return "cancelled";
    // expo-file-system says only this much about an answer it refused.
    return /status \d+/.test(String(error)) ? "refused" : "unreachable";
  }
}

/** By the person: deletes the file, or stops its transfer, and declines it. */
export function removeDownload(fileId: string) {
  const row = findDownload(localDb, fileId);
  const transfer = transfers.get(fileId);
  transfer?.controller.abort();
  if (row) deleteIfThere(fileOf(fileId, row.format));
  const target = transfer?.file ?? row;
  if (target) declineDownload(localDb, target);
}

/** For the automatic pass: deletes the file and forgets it; does nothing while it transfers. */
export function dropDownload(fileId: string) {
  if (transfers.has(fileId)) return;
  const row = findDownload(localDb, fileId);
  if (row) deleteIfThere(fileOf(fileId, row.format));
  forgetDownload(localDb, fileId);
}

function discardFolder() {
  generation++;
  for (const { controller } of transfers.values()) controller.abort();
  deleteIfThere(folder);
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
