import { createHash, randomUUID } from "node:crypto";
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
import { basename, dirname, extname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { safeName } from "@hootshelf/core";
import { ApiError, fsErrorCode } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Catalogues, Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import type { Deps } from "../../deps.ts";
import { isAudioFile } from "../audiobooks/read.ts";
import {
  audioOf,
  filesIn,
  importEntry,
  readStaged,
  type Staged as StagedAudiobook,
  stagedCover,
  uploadEntry,
} from "../audiobooks/staged.ts";
import { storeAudiobook } from "../audiobooks/store.ts";
import { createMatcher, ownIsbns } from "../books/matches.ts";
import { fillNarrators } from "../books/service.ts";
import { resolveCatalogues } from "../catalogues/service.ts";
import { demoMaxFileBytes } from "../demo/limits.ts";
import {
  inspectFile,
  maxFileBytes,
  type Staged as StagedEbook,
  storeEbook,
} from "../ebooks/store.ts";
import { assertNotInLibrary } from "../files/common.ts";
import { inTurn } from "../files/turns.ts";
import { genreIdOf, inLibrary, withGuesses } from "../metadata/guesses.ts";
import { lookupIsbn, merge } from "../metadata/service.ts";
import type { Candidate } from "../metadata/source.ts";
import { maxTranscriptBytes } from "../transcripts/store.ts";
import { imageTypeOf } from "./image-type.ts";

export const maxTrackBytes = 4 * 1024 ** 3;
export const maxPieceBytes = 16 * 1024 * 1024;
export const uploadMaxAge = 24 * 60 * 60 * 1000;
const maxFiles = 500;
const partSuffix = ".part";
const totalSuffix = ".total";
// Disks hold names of 255 bytes, and a file on its way has both suffixes.
const maxNameBytes = 255 - partSuffix.length - totalSuffix.length;
// An upload of an import entry is a file that names the entry.
const importSuffix = ".import";
// Beside an upload's folder, as the folder itself moves into the library.
const namesSuffix = ".names";

const isPathCollision = (error: unknown) => {
  const code = fsErrorCode(error);
  return code === "EEXIST" || code === "ENOTDIR" || code === "EISDIR";
};

const uploadId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const notFound = () => new ApiError(404, "not_found", "Upload not found");
const tooLarge = (message: string) =>
  new ApiError(413, "file_too_large", message);
const notComplete = () =>
  new ApiError(409, "upload_incomplete", "The upload is not complete");

const isEbookName = (name: string) => /\.(epub|pdf)$/i.test(name);
const isVttName = (name: string) => /\.vtt$/i.test(name);
const isSupported = (name: string) =>
  isAudioFile(name) || isEbookName(name) || isVttName(name);

/**
 * Where the upload lives: a folder for sent files with a file of the names
 * they were sent under, or a file for an import entry.
 */
function pathsOf(paths: Paths, id: string) {
  if (!uploadId.test(id)) throw notFound();
  const base = join(paths.uploadsDir, id);
  return {
    folder: base,
    names: `${base}${namesSuffix}`,
    reference: `${base}${importSuffix}`,
  };
}

type Found =
  { kind: "sent"; folder: string } | { kind: "import"; name: string };

async function find(paths: Paths, id: string): Promise<Found> {
  const { folder, reference } = pathsOf(paths, id);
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

export async function deleteStaleUploads(paths: Paths, clock: Clock) {
  const root = paths.uploadsDir;
  const names = await readdir(root).catch(() => [] as string[]);
  for (const name of names) {
    const isOfUpload =
      name.endsWith(namesSuffix) &&
      names.includes(name.slice(0, -namesSuffix.length));
    if (isOfUpload) continue;
    const path = join(root, name);
    const newest = await newestChange(path).catch(() => null);
    if (newest !== null && clock.now() - newest > uploadMaxAge) {
      const id = name.endsWith(importSuffix)
        ? name.slice(0, -importSuffix.length)
        : name;
      openedCache.delete(join(root, id));
      await rm(path, { recursive: true, force: true });
      await rm(`${path}${namesSuffix}`, { force: true });
    }
  }
}

/**
 * Starts an upload: empty, to send files to, or holding the entry of the
 * import folder named `from.import`. Uploads nothing touched for a day go.
 */
export async function createUpload(
  paths: Paths,
  clock: Clock,
  from: { import?: string } = {},
) {
  await deleteStaleUploads(paths, clock);
  const id = randomUUID();
  const { folder, reference } = pathsOf(paths, id);
  if (from.import === undefined) {
    await mkdir(folder, { recursive: true });
  } else {
    await importEntry(paths, from.import);
    await mkdir(dirname(reference), { recursive: true });
    await writeFile(reference, from.import);
  }
  return id;
}

/** An upload that holds `bytes` as the file `name`, as if it had been sent. */
export async function createUploadOf(
  paths: Paths,
  clock: Clock,
  name: string,
  bytes: Uint8Array,
) {
  const id = await createUpload(paths, clock);
  await writeFile(join(pathsOf(paths, id).folder, safeName(name)), bytes);
  return id;
}

/** The upload's files; a file that is not complete holds `size` bytes so far. */
export async function uploadState(paths: Paths, id: string) {
  const found = await find(paths, id);
  const files = [];
  if (found.kind === "import") {
    const entry = await importEntry(paths, found.name);
    const { root, files: audio } = await audioOf(entry);
    for (const path of audio.sort()) {
      const info = await stat(join(root, path)).catch((error) => {
        if (fsErrorCode(error) === "ENOENT") return null;
        throw error;
      });
      if (info) files.push({ name: path, size: info.size, complete: true });
    }
    return { files };
  }
  const sentAs = new Map(
    [...(await readNames(paths, id))].map(([sent, path]) => [path, sent]),
  );
  for (const path of (await filesIn(found.folder)).sort()) {
    if (path.endsWith(totalSuffix)) continue;
    const complete = !path.endsWith(partSuffix);
    const info = await stat(join(found.folder, path)).catch((error) => {
      if (fsErrorCode(error) === "ENOENT") return null;
      throw error;
    });
    if (!info) continue;
    const name = complete ? path : path.slice(0, -partSuffix.length);
    const sent = sentAs.get(name) ?? name;
    files.push({
      name,
      ...(sent === name ? {} : { sentAs: sent }),
      size: info.size,
      complete,
    });
  }
  return { files };
}

/**
 * A file or folder name of the upload made safe, with a number before its
 * ending when it is not the first of that name. It stays whole if a disk can
 * hold it, as tracks without tags are ordered and titled by their names. A
 * longer one is cut before its ending and told apart by a hash.
 */
function segmentOf(text: string, nth = 1) {
  const name = safeName(text, { whole: true });
  const ending = isSupported(name) ? extname(name) : "";
  const end = `${nth > 1 ? ` (${nth})` : ""}${ending}`;
  const whole = name.slice(0, name.length - ending.length) + end;
  if (Buffer.byteLength(whole) <= maxNameBytes) return whole;
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
  const cutEnd = ` ${hash}${end}`;
  const start = Buffer.from(name).subarray(0, maxNameBytes - cutEnd.length);
  // As a stream, a character that was cut in half is left out.
  return new TextDecoder().decode(start, { stream: true }) + cutEnd;
}

/** The files and folders sent to the upload, with their paths inside it. */
async function readNames(paths: Paths, id: string) {
  const text = await readFile(pathsOf(paths, id).names, "utf8").catch(
    (error) => {
      if (fsErrorCode(error) === "ENOENT") return "[]";
      throw error;
    },
  );
  return new Map(JSON.parse(text) as [sent: string, path: string][]);
}

/**
 * The file's path inside the upload, every segment made safe. Names that
 * become the same, compared without case for case-insensitive file systems, get
 * a number. Which name has which path is kept: every piece brings only the
 * name, which has to lead to the same file again, also after a restart.
 */
async function pathOf(paths: Paths, id: string, name: string) {
  const segments = name.split("/").filter((segment) => segment !== "");
  const last = segments.at(-1);
  if (last === undefined || !isSupported(segmentOf(last))) {
    throw new ApiError(
      400,
      "unsupported_file",
      "Only EPUB, PDF, MP3, M4A, M4B and VTT files can be added",
    );
  }
  const file = pathsOf(paths, id).names;
  return inTurn(file, async () => {
    const names = await readNames(paths, id);
    const known = names.size;
    const taken = new Set([...names.values()].map((it) => it.toLowerCase()));
    let path = "";
    for (const [index, segment] of segments.entries()) {
      const sent = segments.slice(0, index + 1).join("/");
      const parent = path && `${path}/`;
      let own = names.get(sent);
      for (let nth = 1; own === undefined; nth++) {
        const wanted = parent + segmentOf(segment, nth);
        if (!taken.has(wanted.toLowerCase())) own = wanted;
      }
      names.set(sent, own);
      path = own;
    }
    if (names.size > known) {
      // Written aside first: a full disk must not cost the names it has.
      await writeFile(`${file}.new`, JSON.stringify([...names]));
      await rename(`${file}.new`, file);
    }
    return path;
  });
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

/** The most one file may hold: a transcript less than an e-book, less than a track. */
function limitOf(path: string, demo: boolean) {
  const limit = isVttName(path)
    ? maxTranscriptBytes
    : isEbookName(path)
      ? maxFileBytes
      : maxTrackBytes;
  return demo ? Math.min(limit, demoMaxFileBytes) : limit;
}

/**
 * Appends a piece to the file `name` of the upload. It must start at the size
 * the server holds; the file loses its `.part` when that size reaches `total`.
 * An upload holds audio files, or one e-book.
 */
export async function appendPiece(
  paths: Paths,
  id: string,
  name: string,
  at: { offset: number; total: number },
  body: ReadableStream<Uint8Array>,
  demo = false,
) {
  const found = await find(paths, id);
  if (found.kind === "import") {
    throw new ApiError(
      400,
      "bad_request",
      "An upload of the import folder takes no files",
    );
  }
  const path = await pathOf(paths, id, name);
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
  const cacheKey = pathsOf(paths, id).folder;
  openedCache.delete(cacheKey);
  receiving.add(final);
  try {
    return await receivePiece(found.folder, path, at, body);
  } finally {
    openedCache.delete(cacheKey);
    receiving.delete(final);
  }
}

async function readExpectedTotal(path: string) {
  const raw = await readFile(path, "utf8").catch(() => null);
  if (raw === null) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : null;
}

async function receivePiece(
  folder: string,
  path: string,
  { offset, total }: { offset: number; total: number },
  body: ReadableStream<Uint8Array>,
) {
  const final = join(folder, path);
  const part = `${final}${partSuffix}`;
  const meta = `${part}${totalSuffix}`;
  const finalStat = await stat(final).catch(() => null);
  if (finalStat?.isDirectory()) {
    throw new ApiError(400, "bad_request", "Path collides with a folder");
  }
  const finished = finalStat?.size ?? null;
  if (finished !== null) {
    throw new ApiError(409, "offset_mismatch", "The file is already complete", {
      size: finished,
    });
  }
  const partial = await sizeOf(part);
  const held = partial ?? 0;
  if (partial === null) {
    const others = (await filesIn(folder))
      .filter((file) => !file.endsWith(totalSuffix))
      .map((file) =>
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
    // Each track can bring a VTT file, which does not count against the tracks.
    const alike = others.filter((file) => isVttName(file) === isVttName(path));
    if (alike.length >= maxFiles) {
      throw new ApiError(
        409,
        "too_many_files",
        "An upload holds up to 500 files",
      );
    }
  } else {
    const expected = await readExpectedTotal(meta);
    if (expected !== null && expected !== total) {
      throw new ApiError(
        400,
        "bad_request",
        "The file's total size does not match",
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
  try {
    await mkdir(dirname(final), { recursive: true });
    if (partial === null) await writeFile(meta, String(total));
  } catch (error) {
    if (isPathCollision(error)) {
      throw new ApiError(400, "bad_request", "Path collides with another file");
    }
    throw error;
  }
  try {
    await pipeline(
      Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0]),
      limited(allowed, reason),
      createWriteStream(part, { flags: "a" }),
    );
  } catch (error) {
    if (error instanceof ApiError) {
      if (offset === 0) {
        await rm(part, { force: true }).catch(() => {});
        await rm(meta, { force: true }).catch(() => {});
      } else {
        await truncate(part, offset).catch(() => {});
      }
    } else if (offset === 0 && (await sizeOf(part)) === 0) {
      await rm(part, { force: true }).catch(() => {});
      await rm(meta, { force: true }).catch(() => {});
    }
    if (isPathCollision(error)) {
      throw new ApiError(400, "bad_request", "Path collides with another file");
    }
    throw error;
  }

  const size = (await sizeOf(part)) ?? 0;
  const complete = size === total;
  if (complete) {
    await rename(part, final);
    await rm(meta, { force: true }).catch(() => {});
  }
  return { size, complete };
}

/** What a complete upload holds: one e-book, or the tracks of an audiobook. */
export type Opened =
  | { kind: "ebook"; name: string; staged: StagedEbook }
  | { kind: "audiobook"; staged: StagedAudiobook };

const maxCachedUploads = 32;
const openedCache = new Map<string, Opened>();

/** What the cache holds, for tests. */
export const cachedOpened = () => [...openedCache.values()];

function cacheOpened(key: string, opened: Opened) {
  openedCache.delete(key);
  openedCache.set(key, opened);
  if (openedCache.size > maxCachedUploads) {
    const oldest = openedCache.keys().next().value;
    if (oldest !== undefined) openedCache.delete(oldest);
  }
}

function assertOpenedNotInLibrary(db: Db, opened: Opened) {
  if (opened.kind === "ebook") {
    assertNotInLibrary(db, "ebook", [opened.staged.sha256]);
  } else {
    assertNotInLibrary(
      db,
      "audio",
      opened.staged.layout.tracks.map((track) => track.sha256),
    );
  }
}

/**
 * Reads what the upload holds. Refuses an upload that is not complete (409
 * `upload_incomplete`) and files the library has (409 `duplicate_file`).
 * Caches the inspected result per upload until mutated, discarded or consumed;
 * it holds no file bytes, but the lines of a transcript. An import entry is
 * the user's own folder and may change at any time, so it is read again each
 * time.
 */
export async function openUpload(
  db: Db,
  paths: Paths,
  id: string,
): Promise<Opened> {
  const key = pathsOf(paths, id).folder;
  const cached = openedCache.get(key);
  if (cached) {
    assertOpenedNotInLibrary(db, cached);
    cacheOpened(key, cached);
    return cached;
  }

  const found = await find(paths, id);
  let opened: Opened;
  if (found.kind === "import") {
    const entry = await importEntry(paths, found.name);
    return {
      kind: "audiobook",
      staged: await readStaged(db, entry),
    };
  } else {
    const files = (await filesIn(found.folder)).filter(
      (file) => !file.endsWith(totalSuffix),
    );
    if (files.length === 0 || files.some((file) => file.endsWith(partSuffix))) {
      throw notComplete();
    }
    const [only] = files;
    if (files.length === 1 && only && isEbookName(only)) {
      opened = {
        kind: "ebook",
        name: basename(only),
        staged: await inspectFile(db, join(found.folder, only)),
      };
    } else {
      opened = {
        kind: "audiobook",
        staged: await readStaged(db, uploadEntry(found.folder)),
      };
    }
  }
  cacheOpened(key, opened);
  return opened;
}

const coverUrlOf = (id: string) => `/api/v1/uploads/${id}/cover`;

/** The file's own metadata, completed by a catalogue lookup of its ISBN. */
async function candidateOf(
  catalogues: Catalogues,
  staged: StagedEbook,
): Promise<Candidate | null> {
  const epub = staged.epub;
  const fromFile: Candidate | null = epub?.title
    ? {
        isbn13: epub.isbns[0] ?? null,
        title: epub.title,
        subtitle: null,
        authors: epub.authors,
        description: epub.description,
        pageCount: null,
        publishedYear: epub.publishedYear,
        language: epub.language,
        coverUrl: null,
        publisher: null,
        sources: ["epub"],
        categories: [],
        bindings: [],
        series: epub.series,
      }
    : null;
  const isbn = epub?.isbns[0];
  const found = isbn ? await lookupIsbn(catalogues, isbn) : null;
  if (found === null || typeof found === "string") return fromFile;
  return fromFile ? merge(fromFile, found) : found;
}

/**
 * Returns the upload's files and, once every file is complete, what they hold
 * together with catalogue metadata and library matches.
 */
export async function getUpload(
  { db, paths, config }: Pick<Deps, "db" | "paths" | "config">,
  userId: string,
  id: string,
) {
  const { files } = await uploadState(paths, id);
  if (files.length === 0 || files.some((file) => !file.complete)) {
    return { id, files, contents: null };
  }
  const opened = await openUpload(db, paths, id);
  const match = createMatcher(db, userId);
  if (opened.kind === "ebook") {
    const { staged, name } = opened;
    const catalogues = resolveCatalogues(db, config.catalogues);
    const candidate = await candidateOf(catalogues, staged);
    return {
      id,
      files,
      contents: {
        kind: "ebook" as const,
        name,
        format: staged.format,
        size: staged.size,
        isProtected: staged.epub?.isProtected ?? false,
        candidate: candidate && withGuesses(db, catalogues, match, candidate),
        coverUrl: staged.epub?.cover ? coverUrlOf(id) : null,
      },
    };
  }
  const { staged } = opened;
  const { isbn13, series, categories, ...about } = staged.candidate;
  const isbns = ownIsbns(db, { ...about, isbns: isbn13 ? [isbn13] : [] });
  return {
    id,
    files,
    contents: {
      kind: "audiobook" as const,
      name: staged.name,
      size: staged.layout.size,
      duration: staged.layout.duration,
      tracks: staged.layout.tracks.length,
      chapters: staged.layout.chapters.length,
      candidate: {
        ...about,
        genreId: genreIdOf(db, categories, about.subtitle),
        isbn13: isbns[0] ?? null,
        series: series && inLibrary(db, series),
        matches: match({ ...about, isbns }),
      },
      coverUrl: staged.coverFile ? coverUrlOf(id) : null,
    },
  };
}

/**
 * The cover the upload brings, an EPUB's or an audiobook's picture, with its
 * media type told by its bytes. Its file name or tags may claim any type, such
 * as HTML or SVG that would run as a page of the server's own, so 400
 * `invalid_image` for all but JPEG, PNG, WebP and GIF.
 */
export async function uploadCover(db: Db, paths: Paths, id: string) {
  const opened = await openUpload(db, paths, id);
  const bytes =
    opened.kind === "ebook"
      ? opened.staged.epub?.cover
      : await stagedCover(opened.staged);
  if (!bytes) return null;
  const type = imageTypeOf(bytes);
  if (!type) {
    throw new ApiError(400, "invalid_image", "The cover is not an image");
  }
  return { bytes, type };
}

/**
 * Deletes the upload. An import entry is the user's own and stays where it
 * is; adding moves it away. An upload that is gone already is no error.
 */
export async function discardUpload(paths: Paths, id: string) {
  const { folder, names, reference } = pathsOf(paths, id);
  openedCache.delete(folder);
  await rm(folder, { recursive: true, force: true });
  await rm(names, { force: true });
  await rm(reference, { force: true });
}

/** Attaches an already-opened upload to a book, then discards the upload. */
export async function attachOpened(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  uploadId: string,
  opened: Opened,
  bookId: string,
  replace?: boolean,
) {
  if (opened.kind === "ebook") {
    await storeEbook(db, paths, clock, userId, bookId, opened.staged, replace);
  } else {
    await storeAudiobook(
      db,
      paths,
      clock,
      userId,
      bookId,
      opened.staged,
      replace,
    );
  }
  await discardUpload(paths, uploadId);
}

/** Attaches a complete upload to a book, then discards the upload. */
export async function attachUpload(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  uploadId: string,
  bookId: string,
  replace?: boolean,
) {
  const opened = await openUpload(db, paths, uploadId);
  await attachOpened(
    db,
    paths,
    clock,
    userId,
    uploadId,
    opened,
    bookId,
    replace,
  );
  if (opened.kind === "audiobook") {
    fillNarrators(db, bookId, opened.staged.candidate.narrators);
  }
}

const legacyUploadsRemovedKey = "legacy_uploads_removed";

/** Removes the pre-1.0 `DATA_DIR/uploads` folder once. */
export async function removeLegacyUploadsOnce(db: Db, paths: Paths) {
  if (getMeta(db, legacyUploadsRemovedKey)) return;
  await rm(join(paths.dataDir, "uploads"), { recursive: true, force: true });
  setMeta(db, legacyUploadsRemovedKey, "1");
}
