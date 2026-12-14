import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { and, eq, ne } from "drizzle-orm";
import { parseFile } from "music-metadata";
import { ApiError } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import { audioTrack, bookFile } from "../../db/schema.ts";
import {
  coverOf,
  isAudioFile,
  type Layout,
  layoutOf,
  readTrack,
} from "./read.ts";

/** An audiobook that waits to be added: an import entry, or the files of an upload. */
export type Entry = { name: string; path: string; single: boolean };

export type Staged = {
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

const isPlainName = (name: string) =>
  name !== "" &&
  name !== "." &&
  name !== ".." &&
  !/[/\\]/.test(name) &&
  !name.includes("\0");

/** The entry of the import folder with this name; 404 when there is none. */
export async function importEntry(
  { importDir }: Pick<Paths, "importDir">,
  name: string,
): Promise<Entry> {
  if (!isPlainName(name)) throw notStaged();
  const path = join(importDir, name);
  const found = await stat(path).catch(() => null);
  if (!found) throw notStaged();
  return { name, path, single: found.isFile() };
}

/** The files of an upload's folder, as one audiobook. */
export const uploadEntry = (folder: string): Entry => ({
  name: "Audiobook",
  path: folder,
  single: false,
});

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

const entryRoot = ({ importDir }: Pick<Paths, "importDir">, entry: Entry) =>
  entry.single ? importDir : entry.path;

/** The entry's audio files, as paths below `root`. */
export async function audioOf(paths: Pick<Paths, "importDir">, entry: Entry) {
  return {
    root: entryRoot(paths, entry),
    files: await entryFiles(entry),
  };
}

async function quickDuration(file: string) {
  try {
    const { format } = await parseFile(file, { duration: false });
    return Math.round((format.duration ?? 0) * 1000);
  } catch {
    return 0;
  }
}

export async function listImport(paths: Pick<Paths, "importDir">) {
  const names = await readdir(paths.importDir).catch(() => [] as string[]);
  const items: {
    name: string;
    files: number;
    size: number;
    duration: number;
  }[] = [];
  for (const name of names.sort()) {
    if (name.startsWith(".")) continue;
    const entry = await importEntry(paths, name).catch(() => null);
    if (!entry) continue;
    const { root, files } = await audioOf(paths, entry);
    if (files.length === 0) continue;
    let size = 0;
    let duration = 0;
    let count = 0;
    for (const file of files) {
      const info = await stat(join(root, file)).catch((error) => {
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          (error as { code?: unknown }).code === "ENOENT"
        ) {
          return null;
        }
        throw error;
      });
      if (!info) continue;
      size += info.size;
      duration += await quickDuration(join(root, file));
      count += 1;
    }
    if (count === 0) continue;
    items.push({
      name,
      files: count,
      size,
      duration,
    });
  }
  return items;
}

const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp"]);

async function coverImageIn(folder: string) {
  const names = await readdir(folder).catch(() => [] as string[]);
  const image = names
    .sort()
    .find(
      (name) =>
        /^(cover|folder)\./i.test(name) &&
        imageExtensions.has(extname(name).toLowerCase()),
    );
  return image ? join(folder, image) : null;
}

/** 409 `duplicate_file` for a track the library has, apart from `exceptFileId`'s own. */
export function assertNotInLibrary(
  db: Pick<DbOrTx, "select">,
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

/** Reads every track of the entry and refuses what the library has. */
export async function readStaged(
  db: Db,
  paths: Pick<Paths, "importDir">,
  entry: Entry,
): Promise<Staged> {
  const { root, files } = await audioOf(paths, entry);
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

/**
 * The cover to give the book, a picture inside a track, else an image file;
 * as bytes, which may be anything.
 */
export async function stagedCover(staged: Staged) {
  if (!staged.coverFile) return null;
  const embedded = await coverOf(staged.coverFile).catch(() => null);
  if (embedded) return embedded;
  return new Uint8Array(await readFile(staged.coverFile));
}
