import type { ErrorCode } from "@hootshelf/server";
import type { InferResponseType } from "hono/client";
import { ApiError, api, unwrap } from "../../lib/api";

export const pieceSize = 8 * 1024 * 1024;
const retries = 3;
const retryDelayMs = 1000;
const conflictRetries = 5;
const conflictDelayMs = 250;
const legacyStorageKey = "uploads.upload";
const storagePrefix = "uploads.upload.";
const audioExtensions = [".mp3", ".m4a", ".m4b"];

export const audioTypes = [...audioExtensions, ".vtt"].join(",");

type Named = { name: string; webkitRelativePath?: string; size: number };

/** An upload whose pieces kept failing; choosing the same files continues it. */
export class UploadStopped extends Error {}

/**
 * The audio files and their transcripts with their names inside the
 * audiobook: for a chosen folder the path below the folder itself. Safari
 * lets people choose several folders at once; then the names keep the folder,
 * as each may hold a `01.mp3`. Names that are still the same get a number;
 * then no transcript is taken, as it could belong to either. Sorted by name.
 */
export function audioFilesOf(files: Named[]) {
  const chosen = files.map((file, index) => ({
    path: file.webkitRelativePath || file.name,
    folder: file.webkitRelativePath?.split("/")[0] ?? "",
    index,
  }));
  const audio = chosen.filter(({ path }) =>
    audioExtensions.some((extension) => path.toLowerCase().endsWith(extension)),
  );
  const oneFolder = new Set(audio.map(({ folder }) => folder)).size === 1;
  const inAudiobook = ({ path, folder, index }: (typeof chosen)[number]) => ({
    name: folder && oneFolder ? path.slice(folder.length + 1) : path,
    index,
  });
  const tracks = numbered(audio.map(inAudiobook));
  const transcripts: typeof tracks = tracks.some((track) => track.numbered)
    ? []
    : transcriptsOf(audio, chosen).map(inAudiobook);
  return [...tracks, ...transcripts].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

/**
 * The files named like an audio file, `01.vtt` or `01.mp3.vtt`, compared as
 * the server compares names.
 */
function transcriptsOf<File extends { path: string }>(
  audio: File[],
  chosen: File[],
) {
  const caseless = (path: string) => path.normalize("NFC").toLowerCase();
  const names = new Set(
    audio.flatMap(({ path }) => [
      caseless(`${path.slice(0, path.lastIndexOf("."))}.vtt`),
      caseless(`${path}.vtt`),
    ]),
  );
  return chosen.filter(({ path }) => names.has(caseless(path)));
}

/** Gives all but the first file of a name a number, `01 (2).mp3`. */
function numbered(files: { name: string; index: number }[]) {
  const taken = new Set(files.map(({ name }) => name));
  const seen = new Set<string>();
  return files.map(({ name, index }) => {
    let own = name;
    if (seen.has(name)) {
      const ending = name.lastIndexOf(".");
      for (let nth = 2; taken.has(own); nth++) {
        own = `${name.slice(0, ending)} (${nth})${name.slice(ending)}`;
      }
      taken.add(own);
    }
    seen.add(name);
    return { name: own, index, ...(own === name ? {} : { numbered: true }) };
  });
}

/** Names and sizes of the files, so that the same files are recognised again. */
export const fingerprint = (files: { name: string; size: number }[]) =>
  files
    .map((file) => `${file.name}\t${file.size}`)
    .sort()
    .join("\n");

export const ebookTypes = ".epub,.pdf,application/epub+zip,application/pdf";

export const ebookFingerprint = (file: Pick<Named, "name" | "size">) =>
  fingerprint([{ name: file.name, size: file.size }]);

export const audiobookFingerprint = (files: Named[]) =>
  fingerprint(
    audioFilesOf(files).map(({ name, index }) => ({
      name,
      size: files[index]?.size ?? 0,
    })),
  );

function hashFingerprint(print: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < print.length; i++) {
    const ch = print.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

/** The localStorage key that remembers a resumable upload for `print`. */
export const uploadStorageKey = (print: string) =>
  `${storagePrefix}${hashFingerprint(print)}`;

/**
 * The next piece of a file, from what the server holds; null when done. Throws
 * when the server holds another file in its place, which would be missing if
 * it counted as sent.
 */
export function nextPiece(
  state: { size: number; complete: boolean } | undefined,
  fileSize: number,
) {
  const offset = state?.size ?? 0;
  if (offset === fileSize) return null;
  if (state?.complete || offset > fileSize) throw new UploadStopped();
  return { offset, end: Math.min(offset + pieceSize, fileSize) };
}

type Remembered = { id: string; fingerprint: string };

function readRemembered(key: string): Remembered | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    return typeof value?.id === "string" &&
      typeof value?.fingerprint === "string"
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

function rememberedKeys() {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key === legacyStorageKey || key?.startsWith(storagePrefix)) {
      keys.push(key);
    }
  }
  return keys;
}

function remembered(print: string): Remembered | undefined {
  const entry = readRemembered(uploadStorageKey(print));
  if (entry?.fingerprint === print) return entry;
  const legacy = readRemembered(legacyStorageKey);
  return legacy?.fingerprint === print ? legacy : undefined;
}

/** Forgets a remembered upload by id, or all remembered uploads when omitted. */
export function forgetUpload(id?: string) {
  for (const key of rememberedKeys()) {
    if (id === undefined || readRemembered(key)?.id === id) {
      localStorage.removeItem(key);
    }
  }
}

/**
 * Deletes an upload on the server. An upload of an import entry only lets go
 * of the entry, which stays in the import folder.
 */
export async function discardUpload(id: string) {
  await unwrap(api.uploads[":id"].$delete({ param: { id } })).catch(
    () => undefined,
  );
}

/** Cancels a remembered upload: its server copy goes, nothing is kept. */
export async function cancelRememberedUpload(print?: string) {
  if (print !== undefined) {
    const key = uploadStorageKey(print);
    const entry = readRemembered(key);
    localStorage.removeItem(key);
    if (entry?.fingerprint === print) await discardUpload(entry.id);
    return;
  }
  const ids: string[] = [];
  for (const key of rememberedKeys()) {
    const entry = readRemembered(key);
    localStorage.removeItem(key);
    if (entry) ids.push(entry.id);
  }
  await Promise.all(ids.map(discardUpload));
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });

type State = InferResponseType<
  (typeof api.uploads)[":id"]["files"]["$put"],
  200
>;

function parseState(value: unknown): State {
  if (
    typeof value === "object" &&
    value !== null &&
    "size" in value &&
    "complete" in value &&
    typeof value.size === "number" &&
    typeof value.complete === "boolean"
  ) {
    return { size: value.size, complete: value.complete };
  }
  throw new UploadStopped();
}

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
      if (res.status < 500) {
        return parseState(await unwrap(Promise.resolve(res)));
      }
      const body = (await res.json().catch(() => null)) as {
        error?: { code?: ErrorCode; message?: string } & Record<
          string,
          unknown
        >;
      } | null;
      if (body?.error?.code && body.error.code !== "internal") {
        const {
          code,
          message = res.status.toString(),
          ...details
        } = body.error;
        throw new ApiError(res.status, code, message, details);
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      signal.throwIfAborted();
    }
    if (attempt >= retries) throw new UploadStopped();
    await wait(retryDelayMs, signal);
  }
}

export type Progress = {
  /** What the file under way is called. */
  name: string;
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
 * Sends the audio files and their transcripts in pieces and resolves with the
 * upload's id. An earlier upload of the same files is continued from what the
 * server holds, unless some have the same name.
 */
export async function uploadAudiobook(files: File[], options: Options = {}) {
  const audio = audioFilesOf(files).map(({ name, index, numbered }) => ({
    name,
    file: files[index] as File,
    numbered,
  }));
  if (audio.length === 0) {
    throw new ApiError(400, "unsupported_file", "No audio files");
  }
  if (audio.some(({ numbered }) => numbered)) {
    // Chosen again in another order, the files would swap their numbers, and
    // one could be missing if the upload went on.
    await cancelRememberedUpload(audiobookFingerprint(files));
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
  const earlier = remembered(print);
  if (earlier) {
    try {
      const state = await unwrap(
        api.uploads[":id"].$get(
          { param: { id: earlier.id } },
          { init: { signal } },
        ),
      );
      id = earlier.id;
      held = Object.fromEntries(
        state.files.map((f) => [f.sentAs ?? f.name, f]),
      );
      resumed = true;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
  }
  if (!id) {
    id = (await unwrap(api.uploads.$post({ json: {} }, { init: { signal } })))
      .id;
    localStorage.setItem(
      uploadStorageKey(print),
      JSON.stringify({ id, fingerprint: print }),
    );
  }

  const total = files.reduce((sum, { file }) => sum + file.size, 0);
  const sizes = files.map(({ name, file }) =>
    Math.min(held[name]?.size ?? 0, file.size),
  );
  const report = (position: number) =>
    onProgress({
      name: files[position]?.file.name ?? "",
      file: position + 1,
      count: files.length,
      sent: sizes.reduce((sum, size) => sum + size, 0),
      total,
      resumed,
    });

  for (const [position, { name, file }] of files.entries()) {
    report(position);
    let state = held[name];
    let conflicts = 0;
    for (let piece = nextPiece(state, file.size); piece; ) {
      try {
        state = await sendPiece(id, name, file, piece, signal);
        conflicts = 0;
      } catch (error) {
        const resume = conflictSize(error);
        if (resume === undefined) throw error;
        conflicts++;
        if (conflicts > conflictRetries) throw new UploadStopped();
        await wait(conflictDelayMs * 2 ** (conflicts - 1), signal);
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
