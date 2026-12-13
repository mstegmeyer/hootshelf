import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  truncate,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import { isAudioFile } from "../audiobooks/read.ts";
import {
  audioOf,
  filesIn,
  importEntry,
  readStaged,
  type Staged,
  stagedCover,
  uploadEntry,
  uploadsFolder,
} from "../audiobooks/staged.ts";
import { type Dirs, storeAudiobook } from "../audiobooks/store.ts";
import {
  type AnyFileFormat,
  attachFile,
  inspectFile,
  maxFileBytes,
  safeName,
  type Upload,
} from "../books/files.ts";
import { demoMaxFileBytes } from "../demo/limits.ts";

export const maxTrackBytes = 4 * 1024 ** 3;
export const maxPieceBytes = 16 * 1024 * 1024;
export const uploadMaxAge = 24 * 60 * 60 * 1000;
const maxFiles = 500;
const partSuffix = ".part";
// An upload of an import entry is a file that names the entry.
const importSuffix = ".import";

const uploadId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const notFound = () => new ApiError(404, "not_found", "Upload not found");
const tooLarge = (message: string) =>
  new ApiError(413, "file_too_large", message);
const notComplete = () =>
  new ApiError(409, "upload_incomplete", "The upload is not complete");

const isEbookName = (name: string) => /\.(epub|pdf)$/i.test(name);

/** Where the upload lives: a folder for sent files, a file for an import entry. */
function pathsOf(audiobookDir: string, id: string) {
  if (!uploadId.test(id)) throw notFound();
  const base = join(audiobookDir, uploadsFolder, id);
  return { folder: base, reference: `${base}${importSuffix}` };
}

type Found =
  | { kind: "sent"; folder: string }
  | { kind: "import"; name: string };

async function find(audiobookDir: string, id: string): Promise<Found> {
  const { folder, reference } = pathsOf(audiobookDir, id);
  if ((await stat(folder).catch(() => null))?.isDirectory()) {
    return { kind: "sent", folder };
  }
  const name = await readFile(reference, "utf8").catch(() => null);
  if (name === null) throw notFound();
  return { kind: "import", name };
}

async function newestChange(path: string) {
  let newest = (await stat(path)).mtimeMs;
  for (const file of await filesIn(path)) {
    newest = Math.max(newest, (await stat(join(path, file))).mtimeMs);
  }
  return newest;
}

async function deleteStaleUploads(audiobookDir: string) {
  const root = join(audiobookDir, uploadsFolder);
  const names = await readdir(root).catch(() => [] as string[]);
  for (const name of names) {
    const path = join(root, name);
    const newest = await newestChange(path).catch(() => null);
    if (newest !== null && Date.now() - newest > uploadMaxAge) {
      await rm(path, { recursive: true, force: true });
    }
  }
}

/**
 * Starts an upload: empty, to send files to, or holding the entry of the
 * import folder named `from.import`. Uploads nothing touched for a day go.
 */
export async function createUpload(
  audiobookDir: string,
  from: { import?: string } = {},
) {
  await deleteStaleUploads(audiobookDir);
  const id = randomUUID();
  const { folder, reference } = pathsOf(audiobookDir, id);
  if (from.import === undefined) {
    await mkdir(folder, { recursive: true });
  } else {
    await importEntry(audiobookDir, from.import);
    await mkdir(dirname(reference), { recursive: true });
    await writeFile(reference, from.import);
  }
  return id;
}

/** An upload that holds `bytes` as the file `name`, as if it had been sent. */
export async function createUploadOf(
  audiobookDir: string,
  name: string,
  bytes: Uint8Array,
) {
  const id = await createUpload(audiobookDir);
  await writeFile(
    join(pathsOf(audiobookDir, id).folder, safeName(name)),
    bytes,
  );
  return id;
}

/** The upload's files; a file that is not complete holds `size` bytes so far. */
export async function uploadState(audiobookDir: string, id: string) {
  const found = await find(audiobookDir, id);
  const files = [];
  if (found.kind === "import") {
    const entry = await importEntry(audiobookDir, found.name);
    const { root, files: paths } = await audioOf(audiobookDir, entry);
    for (const path of paths.sort()) {
      const { size } = await stat(join(root, path));
      files.push({ name: path, size, complete: true });
    }
    return { files };
  }
  for (const path of (await filesIn(found.folder)).sort()) {
    const complete = !path.endsWith(partSuffix);
    files.push({
      name: complete ? path : path.slice(0, -partSuffix.length),
      size: (await stat(join(found.folder, path))).size,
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
  if (last === undefined || !(isAudioFile(last) || isEbookName(last))) {
    throw new ApiError(
      400,
      "unsupported_file",
      "Only EPUB, PDF, MP3, M4A and M4B files can be added",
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

/** The most one file may hold: an e-book less than an audio track. */
function limitOf(path: string, demo: boolean) {
  const limit = isEbookName(path) ? maxFileBytes : maxTrackBytes;
  return demo ? Math.min(limit, demoMaxFileBytes) : limit;
}

/**
 * Appends a piece to the file `name` of the upload. It must start at the size
 * the server holds; the file loses its `.part` when that size reaches `total`.
 * An upload holds audio files, or one e-book.
 */
export async function appendPiece(
  audiobookDir: string,
  id: string,
  name: string,
  at: { offset: number; total: number },
  body: ReadableStream<Uint8Array>,
  demo = false,
) {
  const found = await find(audiobookDir, id);
  if (found.kind === "import") {
    throw new ApiError(
      400,
      "bad_request",
      "An upload of the import folder takes no files",
    );
  }
  const path = pathOf(name);
  const { total } = at;
  if (total < 1) {
    throw new ApiError(400, "bad_request", "A file has at least one byte");
  }
  const limit = limitOf(path, demo);
  if (total > limit) {
    throw tooLarge(`Files can be up to ${Math.floor(limit / 1024 / 1024)} MB`);
  }

  const final = join(found.folder, path);
  if (receiving.has(final)) {
    throw new ApiError(
      409,
      "piece_in_progress",
      "A piece of this file is on its way",
      { size: (await sizeOf(`${final}${partSuffix}`)) ?? 0 },
    );
  }
  receiving.add(final);
  try {
    return await receivePiece(found.folder, path, at, body);
  } finally {
    receiving.delete(final);
  }
}

async function receivePiece(
  folder: string,
  path: string,
  { offset, total }: { offset: number; total: number },
  body: ReadableStream<Uint8Array>,
) {
  const final = join(folder, path);
  const part = `${final}${partSuffix}`;
  const finished = await sizeOf(final);
  const partial = await sizeOf(part);
  const held = finished ?? partial ?? 0;
  if (finished === null && partial === null) {
    const others = (await filesIn(folder)).map((file) =>
      file.endsWith(partSuffix) ? file.slice(0, -partSuffix.length) : file,
    );
    if (
      others.length > 0 &&
      (isEbookName(path) || others.some((file) => isEbookName(file)))
    ) {
      throw new ApiError(
        409,
        "too_many_files",
        "An e-book is uploaded on its own",
      );
    }
    if (others.length >= maxFiles) {
      throw new ApiError(
        409,
        "too_many_files",
        "An upload holds up to 500 files",
      );
    }
  }
  if (offset !== held) {
    throw new ApiError(
      409,
      "offset_mismatch",
      "The piece does not follow the file",
      { size: held },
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

/** What a complete upload holds: one e-book, or the tracks of an audiobook. */
export type Opened =
  | { kind: "ebook"; name: string; upload: Upload }
  | { kind: "audiobook"; staged: Staged };

/**
 * Reads what the upload holds. Refuses an upload that is not complete (409
 * `upload_incomplete`) and files the library has (409 `duplicate_file`).
 */
export async function openUpload(
  db: Db,
  audiobookDir: string,
  id: string,
): Promise<Opened> {
  const found = await find(audiobookDir, id);
  if (found.kind === "import") {
    const entry = await importEntry(audiobookDir, found.name);
    return {
      kind: "audiobook",
      staged: await readStaged(db, audiobookDir, entry),
    };
  }
  const files = await filesIn(found.folder);
  if (files.length === 0 || files.some((file) => file.endsWith(partSuffix))) {
    throw notComplete();
  }
  const [only] = files;
  if (files.length === 1 && only && isEbookName(only)) {
    return {
      kind: "ebook",
      name: basename(only),
      upload: await inspectFile(db, join(found.folder, only)),
    };
  }
  return {
    kind: "audiobook",
    staged: await readStaged(db, audiobookDir, uploadEntry(found.folder)),
  };
}

const imageTypes: [number[], string][] = [
  [[0xff, 0xd8, 0xff], "image/jpeg"],
  [[0x89, 0x50, 0x4e, 0x47], "image/png"],
  [[0x47, 0x49, 0x46], "image/gif"],
];

/** The media type of an image, by its first bytes. */
function imageTypeOf(bytes: Uint8Array) {
  const found = imageTypes.find(([start]) =>
    start.every((byte, index) => bytes[index] === byte),
  );
  if (found) return found[1];
  const text = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
  return text.startsWith("RIFF") && text.endsWith("WEBP")
    ? "image/webp"
    : "application/octet-stream";
}

/** The cover the upload brings: an EPUB's, or an audiobook's picture. */
export async function uploadCover(db: Db, audiobookDir: string, id: string) {
  const opened = await openUpload(db, audiobookDir, id);
  if (opened.kind === "ebook") {
    const cover = opened.upload.epub?.cover;
    return cover ? { bytes: cover, type: imageTypeOf(cover) } : null;
  }
  return stagedCover(opened.staged);
}

/**
 * Deletes the upload. An import entry is the user's own and stays where it
 * is; adding moves it away. An upload that is gone already is no error.
 */
export async function discardUpload(audiobookDir: string, id: string) {
  const { folder, reference } = pathsOf(audiobookDir, id);
  await rm(folder, { recursive: true, force: true });
  await rm(reference, { force: true });
}

/** An upload to give to a book, read and checked once. */
export type Pending = {
  format: AnyFileFormat;
  attach: (bookId: string, replace?: boolean) => Promise<void>;
  discard: () => Promise<void>;
};

export async function pendingUpload(
  db: Db,
  dirs: Dirs,
  userId: string,
  id: string,
): Promise<Pending> {
  const opened = await openUpload(db, dirs.audiobookDir, id);
  const discard = () => discardUpload(dirs.audiobookDir, id);
  if (opened.kind === "ebook") {
    const { upload } = opened;
    return {
      format: upload.format,
      attach: (bookId, replace) =>
        attachFile(db, dirs.ebookDir, userId, bookId, upload, replace),
      discard,
    };
  }
  return {
    format: "audio",
    attach: (bookId, replace) =>
      storeAudiobook(
        db,
        dirs.audiobookDir,
        userId,
        bookId,
        opened.staged,
        replace,
      ),
    discard,
  };
}

const legacyUploadsRemovedKey = "legacy_uploads_removed";

/** Removes the pre-1.0 `DATA_DIR/uploads` folder once. */
export async function removeLegacyUploadsOnce(db: Db, dataDir: string) {
  if (getMeta(db, legacyUploadsRemovedKey)) return;
  await rm(join(dataDir, "uploads"), { recursive: true, force: true });
  setMeta(db, legacyUploadsRemovedKey, "1");
}
