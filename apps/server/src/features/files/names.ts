import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  type BookNames,
  type FilePatterns,
  fileParts,
  trackParts,
} from "@hootshelf/core";
import { and, eq, ne, sql } from "drizzle-orm";
import { importFolder, type Paths, uploadsFolder } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { book, bookFile, series } from "../../db/schema.ts";
import { isAudioFile, withoutAudioEnding } from "../audiobooks/read.ts";
import { bookNotFound } from "../books/find.ts";
import {
  caseless,
  type FileFormat,
  isOnDisk,
  isSameEntry,
  isSystemFile,
  isWithin,
} from "./common.ts";
import { heldNames } from "./turns.ts";

export { holdName } from "./turns.ts";

/** What a pattern can name a book's files by. */
export function bookNames(db: Db, bookId: string): BookNames {
  const found = db
    .select({
      authors: book.authors,
      authorSort: book.sortAs,
      title: book.title,
      series: series.name,
      number: book.seriesPosition,
      year: book.publishedYear,
      language: book.language,
    })
    .from(book)
    .leftJoin(series, eq(series.id, book.seriesId))
    .where(eq(book.id, bookId))
    .get();
  if (!found) throw bookNotFound();
  const { authors, ...names } = found;
  return { author: authors[0] ?? "", ...names };
}

export const reservedFolders = [importFolder, uploadsFolder];

/** Whether a file has the name that a folder needs. */
const isFileAt = (path: string) =>
  statSync(path, { throwIfNoEntry: false })?.isDirectory() === false;

/** The book's file by now; without `path` when what it had is not its own any more. */
export type Current = { id: string; path?: string; tracks?: string[] };

/** Whether a path on disk is one of the book's current files, by whatever letters its disk takes for the same. */
const isOwn = (root: string, path: string, current?: Current) =>
  current?.path !== undefined &&
  [current.path, ...(current.tracks ?? [])].some(
    (name) =>
      name === path ||
      (caseless(name) === caseless(path) &&
        isSameEntry(join(root, name), join(root, path))),
  );

/**
 * Whether a stored file can have the path: no other row has it, compared
 * without case for case-insensitive file systems, and nothing on disk but the
 * file itself.
 */
function isFree(db: Db, root: string, path: string, current?: Current) {
  const takenByRow = db
    .select({ id: bookFile.id })
    .from(bookFile)
    .where(
      and(
        sql`${bookFile.path} = ${path} collate nocase`,
        current ? ne(bookFile.id, current.id) : undefined,
      ),
    )
    .get();
  if (takenByRow) return false;
  return !isOnDisk(join(root, path)) || isOwn(root, path, current);
}

/** `name` with " (2)", " (3)" … before its ending when it is taken. */
function numbered(
  name: string,
  ending: string,
  isTaken: (path: string) => boolean,
) {
  for (let n = 1; ; n++) {
    const path = `${name}${n > 1 ? ` (${n})` : ""}${ending}`;
    if (!isTaken(path)) return path;
  }
}

/** The names as a path, each numbered when it is taken. */
function numberedPath(
  names: string[],
  ending: string,
  isFolderTaken: (path: string) => boolean,
  isTaken: (path: string) => boolean,
) {
  const folder = names
    .slice(0, -1)
    .reduce(
      (above, name) => `${numbered(above + name, "", isFolderTaken)}/`,
      "",
    );
  return numbered(folder + names.at(-1), ending, isTaken);
}

/** What every other audiobook has for itself, now or once it is there, `caseless`. */
const audiobookPaths = (db: Db, audiobookDir: string, ownId?: string) =>
  db
    .select({ path: bookFile.path })
    .from(bookFile)
    .where(
      and(
        eq(bookFile.format, "audio"),
        ownId ? ne(bookFile.id, ownId) : undefined,
      ),
    )
    .all()
    .map(({ path }) => path)
    .concat(heldNames(audiobookDir))
    .map(caseless);

/** Whether both are one folder, also by a link (the dot follows it) or a second mount. */
export const isSameFolder = (a: string, b: string) =>
  a === b || isSameEntry(`${a}/.`, `${b}/.`);

/**
 * The place `pattern` gives the e-book, with " (2)", " (3)" … on the file's
 * name when it is taken. The folder for imports on the way is numbered too.
 * When e-books and audiobooks share a folder, so are the one for uploads and
 * one that is an audiobook's own, as whatever lies in it moves and goes with
 * the audiobook.
 */
export function freeEbookPath(
  db: Db,
  { ebookDir, audiobookDir }: Pick<Paths, "ebookDir" | "audiobookDir">,
  names: BookNames,
  pattern: string,
  format: FileFormat,
  current?: Current,
) {
  const taken = isSameFolder(ebookDir, audiobookDir)
    ? [...audiobookPaths(db, audiobookDir), ...reservedFolders]
    : [importFolder];
  return numberedPath(
    fileParts(pattern, names),
    `.${format}`,
    (path) => taken.includes(caseless(path)),
    (path) => !isFree(db, ebookDir, path, current),
  );
}

/** Complete paths, in the order the files were given. */
export type AudiobookPlace = {
  /** The audiobook's folder, or its only file. */
  path: string;
  tracks: string[];
  others: string[];
};

const audioName = (path: string) => withoutAudioEnding(caseless(path));

/**
 * The names that no other audio file can have, whatever its ending, so that a
 * file which belongs to one can share its name.
 */
const audioNames = (paths: string[]) =>
  new Set(paths.filter(isAudioFile).map(audioName));

/** The files in a folder but for the book's current ones, with or without a row. */
function otherFilesIn(root: string, folder: string, current?: Current) {
  if (!existsSync(join(root, folder))) return [];
  return readdirSync(join(root, folder), { withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map(({ name }) => join(folder, name))
    .filter((path) => !isOwn(root, path, current));
}

/**
 * The place the patterns give an audiobook and each of its files. Its folder
 * is its own: no other audiobook lies in it, and none leads its path through
 * another's. No two audio files differ only in their endings. The choice holds
 * only until the next wait, so take it with `holdName` before that.
 */
export function placeAudiobook(
  db: Db,
  audiobookDir: string,
  names: BookNames,
  patterns: FilePatterns,
  files: {
    /** `ending` with its dot. */
    tracks: { title: string; ending: string }[];
    /** Paths inside the audiobook's folder. */
    others: string[];
  },
  current?: Current,
): AudiobookPlace {
  const ofOthers = [
    ...audiobookPaths(db, audiobookDir, current?.id),
    ...reservedFolders,
  ];
  const isFolderTaken = (path: string) =>
    ofOthers.includes(caseless(path)) || isFileAt(join(audiobookDir, path));
  const isTaken = (path: string) =>
    ofOthers.some((other) => isWithin(other, caseless(path))) ||
    !isFree(db, audiobookDir, path, current);

  const others = files.others.filter((path) => !isSystemFile(path));
  const [only] = files.tracks;
  const isSingle = files.tracks.length === 1 && only !== undefined;
  const single = fileParts(patterns.audiobook, names);
  if (isSingle && others.length === 0) {
    let taken: Set<string> | undefined;
    const path = numberedPath(single, only.ending, isFolderTaken, (path) => {
      taken ??= audioNames([
        ...ofOthers,
        ...otherFilesIn(audiobookDir, dirname(path), current),
      ]);
      return taken.has(audioName(path)) || isTaken(path);
    });
    return { path, tracks: [path], others };
  }

  const parts = isSingle
    ? { folder: single, files: [single.slice(-1)] }
    : trackParts(patterns.tracks, names, files.tracks);
  const folder = numberedPath(parts.folder, "", isFolderTaken, isTaken);
  const used = others.map(caseless);
  const taken = audioNames(others);
  const tracks = files.tracks.map(({ ending }, i) => {
    const path = numberedPath(
      parts.files[i] ?? [],
      ending,
      (name) => used.includes(caseless(name)),
      (name) =>
        taken.has(audioName(name)) ||
        used.some((other) => isWithin(other, caseless(name))),
    );
    used.push(caseless(path));
    taken.add(audioName(path));
    return `${folder}/${path}`;
  });
  return {
    path: folder,
    tracks,
    others: others.map((path) => `${folder}/${path}`),
  };
}
