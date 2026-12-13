import type { Dirent } from "node:fs";
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { and, eq, ne } from "drizzle-orm";
import { parseFile } from "music-metadata";
import { ApiError } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import { audioTrack, bookFile } from "../../db/schema.ts";
import {
  coverOf,
  isAudioFile,
  type Layout,
  layoutOf,
  readTrack,
} from "./read.ts";

export const importFolder = "_import";
export const uploadsFolder = "_uploads";

export type Staged = {
  id: string;
  name: string;
  root: string;
  single: boolean;
  layout: Layout;
  candidate: {
    title: string;
    authors: string[];
    publishedYear: number | null;
  };
  coverFile: string | null;
};

const notStaged = () => new ApiError(404, "not_found", "Audiobook not found");

const importPrefix = "import.";

/** Whether the id names a staged audiobook rather than an uploaded e-book. */
export const isStagedAudiobook = (id: string) =>
  id.startsWith(importPrefix) || id.endsWith(".audio");

type Entry = { name: string; path: string; single: boolean };

const isPlainName = (name: string) =>
  name !== "" &&
  name !== "." &&
  name !== ".." &&
  !/[/\\]/.test(name) &&
  !name.includes("\0");

const uploadId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.audio$/;

/** The folder of an upload, which is staged as a whole. */
export function uploadDir(audiobookDir: string, id: string) {
  if (!uploadId.test(id)) throw notStaged();
  return join(audiobookDir, uploadsFolder, id);
}

function entryNameOf(id: string) {
  if (!id.startsWith(importPrefix)) throw notStaged();
  const name = Buffer.from(id.slice(importPrefix.length), "base64url").toString(
    "utf8",
  );
  if (!isPlainName(name)) throw notStaged();
  return name;
}

const notComplete = () =>
  new ApiError(409, "upload_incomplete", "The upload is not complete");

async function resolveUpload(audiobookDir: string, id: string): Promise<Entry> {
  const path = uploadDir(audiobookDir, id);
  if (!(await stat(path).catch(() => null))?.isDirectory()) throw notStaged();
  const files = await filesIn(path);
  if (files.length === 0 || files.some((file) => file.endsWith(".part"))) {
    throw notComplete();
  }
  return { name: "Audiobook", path, single: false };
}

async function resolve(audiobookDir: string, id: string): Promise<Entry> {
  if (id.endsWith(".audio")) return resolveUpload(audiobookDir, id);
  const name = entryNameOf(id);
  const path = join(audiobookDir, importFolder, name);
  const found = await stat(path).catch(() => null);
  if (!found) throw notStaged();
  return { name, path, single: found.isFile() };
}

/** Every file below `folder`, hidden ones and `.part` files too. */
export async function filesIn(folder: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(join(folder, prefix), {
    withFileTypes: true,
  }).catch(() => [] as Dirent[]);
  const found: string[] = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await filesIn(folder, path)));
    else if (entry.isFile()) found.push(path);
  }
  return found;
}

async function audioFilesIn(folder: string, prefix = ""): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await readdir(join(folder, prefix), { withFileTypes: true });
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...(await audioFilesIn(folder, path)));
    else if (entry.isFile() && isAudioFile(entry.name)) found.push(path);
  }
  return found;
}

const entryFiles = (entry: Entry) =>
  entry.single
    ? isAudioFile(entry.name)
      ? [entry.name]
      : []
    : audioFilesIn(entry.path);

const entryRoot = (audiobookDir: string, entry: Entry) =>
  entry.single ? join(audiobookDir, importFolder) : entry.path;

async function quickDuration(file: string) {
  try {
    const { format } = await parseFile(file, { duration: false });
    return Math.round((format.duration ?? 0) * 1000);
  } catch {
    return 0;
  }
}

export async function listImport(audiobookDir: string) {
  const dir = join(audiobookDir, importFolder);
  const names = await readdir(dir).catch(() => [] as string[]);
  const items: {
    id: string;
    name: string;
    files: number;
    size: number;
    duration: number;
  }[] = [];
  for (const name of names.sort()) {
    if (name.startsWith(".")) continue;
    const entry = await resolve(audiobookDir, importId(name)).catch(() => null);
    if (!entry) continue;
    const root = entryRoot(audiobookDir, entry);
    const files = await entryFiles(entry);
    if (files.length === 0) continue;
    let size = 0;
    let duration = 0;
    for (const file of files) {
      size += (await stat(join(root, file))).size;
      duration += await quickDuration(join(root, file));
    }
    items.push({
      id: importId(name),
      name,
      files: files.length,
      size,
      duration,
    });
  }
  return items;
}

export const importId = (name: string) =>
  `${importPrefix}${Buffer.from(name).toString("base64url")}`;

const imageTypes: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export const imageType = (file: string) =>
  imageTypes[extname(file).toLowerCase()] ?? "application/octet-stream";

async function coverImageIn(folder: string) {
  const names = await readdir(folder).catch(() => [] as string[]);
  const image = names
    .sort()
    .find(
      (name) =>
        /^(cover|folder)\./i.test(name) &&
        extname(name).toLowerCase() in imageTypes,
    );
  return image ? join(folder, image) : null;
}

/** 409 `duplicate_file` for a track the library has, apart from `exceptFileId`'s own. */
export function assertNotInLibrary(
  db: Db,
  hashes: string[],
  exceptFileId?: string,
) {
  for (const hash of hashes) {
    const existing = db
      .select({ bookId: bookFile.bookId })
      .from(audioTrack)
      .innerJoin(bookFile, eq(bookFile.id, audioTrack.fileId))
      .where(
        and(
          eq(audioTrack.sha256, hash),
          exceptFileId ? ne(audioTrack.fileId, exceptFileId) : undefined,
        ),
      )
      .get();
    if (existing) {
      throw new ApiError(
        409,
        "duplicate_file",
        "This file is already in the library",
        { bookId: existing.bookId },
      );
    }
  }
}

/** Resolves the id, reads every track and refuses what the library has. */
export async function readStaged(
  db: Db,
  audiobookDir: string,
  id: string,
): Promise<Staged> {
  const entry = await resolve(audiobookDir, id);
  const root = entryRoot(audiobookDir, entry);
  const files = await entryFiles(entry);
  if (files.length === 0) throw notStaged();
  const tracks = [];
  for (const file of files)
    tracks.push(await readTrack(join(root, file), file));
  const layout = layoutOf(tracks);
  assertNotInLibrary(
    db,
    layout.tracks.map((track) => track.sha256),
  );

  const first = tracks.find((track) => track.path === layout.tracks[0]?.path);
  const withPicture = await firstWithPicture(root, layout);
  const entryTitle = entry.single
    ? entry.name.slice(0, entry.name.length - extname(entry.name).length)
    : entry.name;
  return {
    id,
    name: entry.name,
    root,
    single: entry.single,
    layout,
    candidate: {
      title: first?.album || (entry.single ? first?.title : "") || entryTitle,
      authors: first?.artists ?? [],
      publishedYear: first?.year ?? null,
    },
    coverFile: withPicture ?? (entry.single ? null : await coverImageIn(root)),
  };
}

async function firstWithPicture(root: string, layout: Layout) {
  for (const track of layout.tracks) {
    const file = join(root, track.path);
    if (await coverOf(file).catch(() => null)) return file;
  }
  return null;
}

/** The cover to give the book: a picture inside a track, else an image file. */
export async function stagedCover(staged: Staged) {
  if (!staged.coverFile) return null;
  const embedded = await coverOf(staged.coverFile).catch(() => null);
  if (embedded) return embedded;
  return {
    bytes: new Uint8Array(await readFile(staged.coverFile)),
    type: imageType(staged.coverFile),
  };
}

/**
 * An import entry is the user's own file and stays where it is; storing moves
 * it away, so an entry that is gone is not an error here. An upload's folder
 * is ours and goes.
 */
export async function discardStaged(audiobookDir: string, id: string) {
  if (id.endsWith(".audio")) {
    await rm(uploadDir(audiobookDir, id), { recursive: true, force: true });
    return;
  }
  entryNameOf(id);
}
