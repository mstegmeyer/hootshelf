import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat, truncate } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ApiError } from "../../api/errors.ts";
import { safeName } from "../books/files.ts";
import { isAudioFile } from "./read.ts";
import { filesIn, uploadDir, uploadsFolder } from "./staged.ts";

export const maxTrackBytes = 4 * 1024 ** 3;
export const maxPieceBytes = 16 * 1024 * 1024;
export const uploadMaxAge = 24 * 60 * 60 * 1000;
const maxFiles = 500;
const partSuffix = ".part";

const notFound = () => new ApiError(404, "not_found", "Upload not found");
const tooLarge = (message: string) =>
  new ApiError(413, "file_too_large", message);

async function newestChange(folder: string) {
  let newest = (await stat(folder)).mtimeMs;
  for (const file of await filesIn(folder)) {
    newest = Math.max(newest, (await stat(join(folder, file))).mtimeMs);
  }
  return newest;
}

async function deleteStaleUploads(audiobookDir: string) {
  const root = join(audiobookDir, uploadsFolder);
  const names = await readdir(root).catch(() => [] as string[]);
  for (const name of names) {
    const folder = join(root, name);
    const newest = await newestChange(folder).catch(() => null);
    if (newest !== null && Date.now() - newest > uploadMaxAge) {
      await rm(folder, { recursive: true, force: true });
    }
  }
}

export async function createUpload(audiobookDir: string) {
  await deleteStaleUploads(audiobookDir);
  const id = `${randomUUID()}.audio`;
  await mkdir(uploadDir(audiobookDir, id), { recursive: true });
  return id;
}

async function existingUpload(audiobookDir: string, id: string) {
  const folder = uploadDir(audiobookDir, id);
  const found = await stat(folder).catch(() => null);
  if (!found?.isDirectory()) throw notFound();
  return folder;
}

export async function uploadState(audiobookDir: string, id: string) {
  const folder = await existingUpload(audiobookDir, id);
  const files = [];
  for (const path of (await filesIn(folder)).sort()) {
    const complete = !path.endsWith(partSuffix);
    files.push({
      name: complete ? path : path.slice(0, -partSuffix.length),
      size: (await stat(join(folder, path))).size,
      complete,
    });
  }
  return { files };
}

/** The file's path inside the upload, every segment made safe. */
function pathOf(name: string) {
  const segments = name
    .split("/")
    .filter((segment) => segment !== "")
    .map(safeName);
  const last = segments.at(-1);
  if (last === undefined || !isAudioFile(last)) {
    throw new ApiError(
      400,
      "unsupported_file",
      "Only MP3, M4A and M4B files can be added",
    );
  }
  return segments.join("/");
}

/** Files a piece is being written to: a second piece would interleave with it. */
const receiving = new Set<string>();

const sizeOf = async (path: string) =>
  (await stat(path).catch(() => null))?.size ?? null;

/** Counts what passes and fails the stream before it passes `allowed`. */
const limited = (allowed: number, fail: () => Error) => {
  let seen = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      seen += chunk.length;
      done(seen > allowed ? fail() : null, chunk);
    },
  });
};

/**
 * Appends a piece to the file `name` of the upload. It must start at the size
 * the server holds; the file loses its `.part` when that size reaches `total`.
 * `limit` is the most one file may hold.
 */
export async function appendPiece(
  audiobookDir: string,
  id: string,
  name: string,
  at: { offset: number; total: number },
  body: ReadableStream<Uint8Array>,
  limit: number,
) {
  const folder = await existingUpload(audiobookDir, id);
  const path = pathOf(name);
  const { total } = at;
  if (total < 1) {
    throw new ApiError(400, "bad_request", "A file has at least one byte");
  }
  if (total > limit) {
    throw tooLarge(`Files can be up to ${Math.floor(limit / 1024 / 1024)} MB`);
  }

  const final = join(folder, path);
  if (receiving.has(final)) {
    throw new ApiError(
      409,
      "piece_in_progress",
      "A piece of this file is on its way",
      {
        size: (await sizeOf(`${final}${partSuffix}`)) ?? 0,
      },
    );
  }
  receiving.add(final);
  try {
    return await receivePiece(folder, final, at, body);
  } finally {
    receiving.delete(final);
  }
}

async function receivePiece(
  folder: string,
  final: string,
  { offset, total }: { offset: number; total: number },
  body: ReadableStream<Uint8Array>,
) {
  const part = `${final}${partSuffix}`;
  const finished = await sizeOf(final);
  const partial = await sizeOf(part);
  const held = finished ?? partial ?? 0;
  const isNew = finished === null && partial === null;
  if (isNew && (await filesIn(folder)).length >= maxFiles) {
    throw new ApiError(
      409,
      "too_many_files",
      "An upload holds up to 500 files",
    );
  }
  if (offset !== held) {
    throw new ApiError(
      409,
      "offset_mismatch",
      "The piece does not follow the file",
      {
        size: held,
      },
    );
  }

  const allowed = Math.min(maxPieceBytes, total - offset);
  const reason = () =>
    total - offset < maxPieceBytes
      ? tooLarge("The piece goes past the file's total")
      : tooLarge(`Pieces can be up to ${maxPieceBytes / 1024 / 1024} MB`);
  await mkdir(dirname(final), { recursive: true });
  try {
    await pipeline(
      Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0]),
      limited(allowed, reason),
      createWriteStream(part, { flags: "a" }),
    );
  } catch (error) {
    if (error instanceof ApiError) await truncate(part, offset).catch(() => {});
    throw error;
  }

  const size = (await sizeOf(part)) ?? 0;
  const complete = size === total;
  if (complete) await rename(part, final);
  return { size, complete };
}
