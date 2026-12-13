import { ApiError, api, unwrap } from "../../lib/api";

export const pieceSize = 8 * 1024 * 1024;
const retries = 3;
const retryDelayMs = 1000;
const storageKey = "uploads.upload";
const audioExtensions = [".mp3", ".m4a", ".m4b"];

export const audioTypes = audioExtensions.join(",");

type Named = { name: string; webkitRelativePath?: string; size: number };

/** An upload whose pieces kept failing; choosing the same files continues it. */
export class UploadStopped extends Error {}

/**
 * The audio files with their names inside the audiobook: for a chosen
 * folder the path below the folder itself. Sorted by name.
 */
export function audioFilesOf(files: Named[]) {
  return files
    .map((file, index) => ({
      name: file.webkitRelativePath
        ? file.webkitRelativePath.split("/").slice(1).join("/")
        : file.name,
      index,
    }))
    .filter(({ name }) =>
      audioExtensions.some((extension) =>
        name.toLowerCase().endsWith(extension),
      ),
    )
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Names and sizes of the files, so that the same files are recognised again. */
export const fingerprint = (files: { name: string; size: number }[]) =>
  files
    .map((file) => `${file.name}\t${file.size}`)
    .sort()
    .join("\n");

/** The next piece of a file, from what the server holds; null when done. */
export function nextPiece(
  state: { size: number; complete: boolean } | undefined,
  fileSize: number,
) {
  const offset = state?.size ?? 0;
  if (state?.complete || offset >= fileSize) return null;
  return { offset, end: Math.min(offset + pieceSize, fileSize) };
}

type Remembered = { id: string; fingerprint: string };

function remembered(): Remembered | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    return typeof value?.id === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

export const forgetUpload = () => localStorage.removeItem(storageKey);

/**
 * Deletes an upload on the server. An upload of an import entry only lets go
 * of the entry, which stays in the import folder.
 */
export async function discardUpload(id: string) {
  await unwrap(api.uploads[":id"].$delete({ param: { id } })).catch(
    () => undefined,
  );
}

/** Cancels the upload in progress: its server copy goes, nothing is kept. */
export async function cancelRememberedUpload() {
  const entry = remembered();
  forgetUpload();
  if (entry) await discardUpload(entry.id);
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

type State = { size: number; complete: boolean };

async function sendPiece(
  id: string,
  name: string,
  file: File,
  piece: { offset: number; end: number },
  signal: AbortSignal,
): Promise<State> {
  const path = api.uploads[":id"].files.$path({
    param: { id },
    query: { name, offset: String(piece.offset), total: String(file.size) },
  });
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      const res = await fetch(path, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: file.slice(piece.offset, piece.end),
        signal,
      });
      if (res.status < 500)
        return (await unwrap(Promise.resolve(res))) as State;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      signal.throwIfAborted();
    }
    if (attempt >= retries) throw new UploadStopped();
    await wait(retryDelayMs, signal);
  }
}

export type Progress = {
  file: number;
  count: number;
  sent: number;
  total: number;
  resumed: boolean;
};

type Options = {
  signal?: AbortSignal;
  onProgress?: (progress: Progress) => void;
};

/**
 * Sends the audio files in pieces and resolves with the upload's id. An
 * earlier upload of the same files is continued from what the server holds.
 */
export async function uploadAudiobook(files: File[], options: Options = {}) {
  const audio = audioFilesOf(files).map(({ name, index }) => ({
    name,
    file: files[index] as File,
  }));
  if (audio.length === 0) {
    throw new ApiError(400, "unsupported_file", "No audio files");
  }
  return uploadFiles(audio, options);
}

/** Sends one e-book file in pieces and resolves with the upload's id. */
export const uploadEbook = (file: File, options: Options = {}) =>
  uploadFiles([{ name: file.name, file }], options);

/**
 * Sends the files in pieces under their names and resolves with the upload's
 * id. An earlier upload of the same files is continued from what the server
 * holds.
 */
async function uploadFiles(
  files: { name: string; file: File }[],
  options: Options,
): Promise<string> {
  const signal = options.signal ?? new AbortController().signal;
  const onProgress = options.onProgress ?? (() => {});
  const print = fingerprint(
    files.map(({ name, file }) => ({ name, size: file.size })),
  );

  let id: string | undefined;
  let held: Record<string, State> = {};
  let resumed = false;
  const earlier = remembered();
  if (earlier?.fingerprint === print) {
    try {
      const state = await unwrap(
        api.uploads[":id"].$get({ param: { id: earlier.id } }),
      );
      id = earlier.id;
      held = Object.fromEntries(state.files.map((f) => [f.name, f]));
      resumed = true;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
  }
  if (!id) {
    id = (await unwrap(api.uploads.$post({ json: {} }))).id;
    localStorage.setItem(
      storageKey,
      JSON.stringify({ id, fingerprint: print }),
    );
  }

  const total = files.reduce((sum, { file }) => sum + file.size, 0);
  const sizes = files.map(({ name, file }) =>
    Math.min(held[name]?.size ?? 0, file.size),
  );
  const report = (position: number) =>
    onProgress({
      file: position + 1,
      count: files.length,
      sent: sizes.reduce((sum, size) => sum + size, 0),
      total,
      resumed,
    });

  for (const [position, { name, file }] of files.entries()) {
    report(position);
    let state = held[name];
    for (let piece = nextPiece(state, file.size); piece; ) {
      try {
        state = await sendPiece(id, name, file, piece, signal);
      } catch (error) {
        const resume = conflictSize(error);
        if (resume === undefined) throw error;
        state = { size: resume, complete: false };
      }
      sizes[position] = state.size;
      report(position);
      piece = nextPiece(state, file.size);
    }
  }
  return id;
}

/** Where the server says to continue, for a refused piece that carries it. */
function conflictSize(error: unknown) {
  if (
    error instanceof ApiError &&
    (error.code === "offset_mismatch" || error.code === "piece_in_progress") &&
    typeof error.details.size === "number"
  ) {
    return error.details.size;
  }
  return undefined;
}
