import { Directory, File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import {
  type DownloadTarget,
  type DownloadWay,
  declineAllDownloads,
  declineDownload,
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
  controller: AbortController;
  how: DownloadWay;
  progress: number;
  done: Promise<DownloadResult>;
};

const folder = new Directory(Paths.document, "ebooks");
let folderReady = false;
let generation = 0;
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

export function cancelDownload(fileId: string) {
  transfers.get(fileId)?.controller.abort();
}

export function downloadsGeneration() {
  return generation;
}

/** Joins a running transfer of the file, which a "hand" request turns into a hand download. */
export function fetchFile(
  file: DownloadTarget,
  how: DownloadWay,
  server: string,
  token: string,
): Promise<DownloadResult> {
  const running = transfers.get(file.fileId);
  if (running) {
    if (how === "hand") running.how = "hand";
    return running.done;
  }
  const transfer: Transfer = {
    controller: new AbortController(),
    how,
    progress: 0,
    done: Promise.resolve("cancelled"),
  };
  transfers.set(file.fileId, transfer);
  notify();
  transfer.done = transferFile(file, transfer, server, token).finally(() => {
    transfers.delete(file.fileId);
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
    part = new File(folder, `${file.fileId}.${file.format}.part`);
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

/** By the person: deletes the file and declines it. */
export function removeDownload(fileId: string) {
  const row = findDownload(localDb, fileId);
  cancelDownload(fileId);
  if (row) deleteIfThere(fileOf(fileId, row.format));
  declineDownload(localDb, fileId);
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
  discardFolder();
  declineAllDownloads(localDb);
}

/** Signing out: stops every download and deletes the folder. The table goes with the copy. */
export function clearDownloads() {
  discardFolder();
}
