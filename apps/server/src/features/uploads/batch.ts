import type { Dirent } from "node:fs";
import { lstat, readdir, readFile, rm, rmdir, stat } from "node:fs/promises";
import { extname, join, posix } from "node:path";
import { isCertainMatch, sharesMainTitle } from "@hootshelf/core";
import { ApiError, type ErrorCode, fsErrorCode } from "../../api/errors.ts";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import type { Deps } from "../../deps.ts";
import { isAudioFile } from "../audiobooks/read.ts";
import { saveCover, storeCoverFromUrl } from "../books/covers.ts";
import { EpubError, type PackageMetadata, readOpf } from "../books/epub.ts";
import { findBook } from "../books/find.ts";
import { createMatcher, type Match, ownIsbns } from "../books/matches.ts";
import {
  createBook,
  deleteBookIfUnreferenced,
  unique,
} from "../books/service.ts";
import { resolveCatalogues } from "../catalogues/service.ts";
import {
  maxFileBytes,
  readEbookFile,
  type Staged,
  storeEbook,
} from "../ebooks/store.ts";
import {
  assertFormatFree,
  assertNotInLibrary,
  bookWithFile,
} from "../files/common.ts";
import { isSameFolder } from "../files/names.ts";
import { findDetails, type WantedDetails } from "../metadata/find.ts";
import { withGuesses } from "../metadata/guesses.ts";
import type { Candidate, SourceName } from "../metadata/source.ts";
import { imageTypeOf } from "./image-type.ts";

// E-books in the import folder, added many at once. A folder with a
// `metadata.opf` is a book of a Calibre library: its e-books are one book,
// described by that file and pictured by its `cover.jpg`. Elsewhere, e-books
// of the same name (`Dune.epub`, `Dune.pdf`) are one book.

type ImportDirs = Pick<Paths, "ebookImportDir" | "importDir">;

/**
 * Up to 1.0.0, e-books were imported from the audiobooks' import folder. That
 * is deprecated and goes with 2.0, see `UPGRADE-2.0.md`. The keys of e-books
 * there start with this, which no path inside a folder does.
 */
const audiobookPrefix = "/audiobook/";

const isInAudiobookFolder = (key: string) => key.startsWith(audiobookPrefix);

const importDirOf = (paths: ImportDirs, key: string) =>
  isInAudiobookFolder(key) ? paths.importDir : paths.ebookImportDir;

const withoutPrefix = (key: string) =>
  isInAudiobookFolder(key) ? key.slice(audiobookPrefix.length) : key;

/** E-books of the import folder that become one book. */
export type BatchGroup = {
  /**
   * The first file's path in the import folder, which names the group; after
   * `audiobookPrefix` in the audiobooks' one.
   */
  key: string;
  /** Paths in the import folder, `/`-separated. */
  files: string[];
  folder: string;
  /** Calibre's `metadata.opf`. */
  opf: string | null;
  /** Calibre's cover image. */
  cover: string | null;
};

const isHidden = (name: string) => name.startsWith(".");
const isEbookName = (name: string) => /\.(epub|pdf)$/i.test(name);
const isCoverName = (name: string) => /^cover\.(jpe?g|png|webp)$/i.test(name);
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const pathIn = (folder: string, name: string) =>
  folder ? `${folder}/${name}` : name;

/**
 * The groups of e-books in one folder of the import folder, and the folders
 * in it. Hidden entries are left out; null for a folder that holds audio
 * files, which is an audiobook's, with everything below it.
 */
async function readFolder(importDir: string, folder: string) {
  const entries = await readdir(join(importDir, folder), {
    withFileTypes: true,
  }).catch(() => [] as Dirent[]);
  const visible = entries.filter((entry) => !isHidden(entry.name));
  const files = visible
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort(byName);
  // Single audio files at the top are audiobooks of their own.
  if (folder !== "" && files.some(isAudioFile)) return null;
  const at = (name: string) => pathIn(folder, name);
  const folders = visible
    .filter((entry) => entry.isDirectory())
    .map((entry) => at(entry.name));
  const groups: BatchGroup[] = [];
  const ebooks = files.filter(isEbookName);
  const opf = files.find((name) => name.toLowerCase() === "metadata.opf");
  const [first] = ebooks;
  if (opf && first) {
    const cover = files.find(isCoverName);
    groups.push({
      key: at(first),
      files: ebooks.map(at),
      folder,
      opf: at(opf),
      cover: cover ? at(cover) : null,
    });
  } else {
    const byStem = new Map<string, string[]>();
    for (const name of ebooks) {
      const stem = name.slice(0, -extname(name).length).toLowerCase();
      byStem.set(stem, [...(byStem.get(stem) ?? []), name]);
    }
    for (const names of byStem.values()) {
      groups.push({
        key: at(names[0] as string),
        files: names.map(at),
        folder,
        opf: null,
        cover: null,
      });
    }
  }
  return { groups, folders };
}

/**
 * The groups of e-books below `folder` whose key comes after `after`, in the
 * order of their keys. Folders are read only as far as the caller goes on.
 */
async function* groupsAfter(
  importDir: string,
  after: string,
  folder = "",
): AsyncGenerator<BatchGroup> {
  const held = await readFolder(importDir, folder);
  if (!held) return;
  // The keys below a subfolder start with its path and a slash, which gives
  // them their place among the folder's own.
  const entries = [
    ...held.groups.map((group) => ({ start: group.key, group })),
    ...held.folders.map((path) => ({ start: `${path}/`, group: null, path })),
  ].sort((a, b) => byName(a.start, b.start));
  for (const entry of entries) {
    if (entry.group) {
      if (entry.start > after) yield entry.group;
    } else if (entry.start > after || after.startsWith(entry.start)) {
      yield* groupsAfter(importDir, after, entry.path);
    }
  }
}

/** The groups of both import folders, or of the one that they are. */
async function* allGroupsAfter(
  paths: ImportDirs,
  after: string,
): AsyncGenerator<BatchGroup> {
  if (!isInAudiobookFolder(after)) {
    yield* groupsAfter(paths.ebookImportDir, after);
  }
  if (isSameFolder(paths.ebookImportDir, paths.importDir)) return;
  const inAudiobookFolder = groupsAfter(
    paths.importDir,
    isInAudiobookFolder(after) ? withoutPrefix(after) : "",
  );
  for await (const group of inAudiobookFolder) {
    yield { ...group, key: audiobookPrefix + group.key };
  }
}

const groupNotFound = () =>
  new ApiError(404, "not_found", "Not in the import folder");

/**
 * The group a client names by its key, read from the group's own folder. Only
 * folders that `groupsAfter` enters lead there, so never `..` or a link.
 */
async function findGroup(paths: ImportDirs, key: string): Promise<BatchGroup> {
  const importDir = importDirOf(paths, key);
  const path = withoutPrefix(key);
  let folder = "";
  let held: Awaited<ReturnType<typeof readFolder>> | undefined;
  for (const name of path.split("/").slice(0, -1)) {
    if (name === "" || isHidden(name)) throw groupNotFound();
    folder = pathIn(folder, name);
    const info = await lstat(join(importDir, folder)).catch(() => null);
    held = info?.isDirectory() ? await readFolder(importDir, folder) : null;
    if (!held) throw groupNotFound();
  }
  held ??= await readFolder(importDir, folder);
  const group = held?.groups.find((g) => g.key === path);
  if (!group) throw groupNotFound();
  return { ...group, key };
}

type Read = {
  files: { path: string; staged: Staged }[];
  opf: PackageMetadata | null;
};

/** Reads the group's e-books and Calibre's description of them. */
async function readGroup(importDir: string, group: BatchGroup): Promise<Read> {
  const files = [];
  for (const path of group.files) {
    const full = join(importDir, path);
    const info = await stat(full).catch((error) => {
      if (fsErrorCode(error) === "ENOENT") throw groupNotFound();
      throw error;
    });
    if (info.size > maxFileBytes) {
      throw new ApiError(
        413,
        "file_too_large",
        `Files can be up to ${maxFileBytes / 1024 / 1024} MB`,
      );
    }
    files.push({ path, staged: await readEbookFile(full) });
  }
  let opf: PackageMetadata | null = null;
  if (group.opf) {
    try {
      opf = readOpf(new Uint8Array(await readFile(join(importDir, group.opf))));
    } catch (error) {
      // A file Calibre did not finish writing describes nothing.
      if (!(error instanceof EpubError)) throw error;
    }
  }
  return { files, opf };
}

/** What the files say about the book: Calibre's description, then the EPUB's. */
function bookOf(group: BatchGroup, { files, opf }: Read) {
  const epub = files.find((file) => file.staged.epub)?.staged.epub ?? null;
  const name = posix.basename(group.key);
  return {
    title: opf?.title || epub?.title || name.slice(0, -extname(name).length),
    authors: opf?.authors.length ? opf.authors : (epub?.authors ?? []),
    isbns: unique([...(opf?.isbns ?? []), ...(epub?.isbns ?? [])]),
    language: opf?.language ?? epub?.language ?? null,
    description: opf?.description ?? epub?.description ?? null,
    publishedYear: opf?.publishedYear ?? epub?.publishedYear ?? null,
    series: opf?.series ?? epub?.series ?? null,
  };
}

/** What to look the group's book up by. */
const wantedOf = (group: BatchGroup, read: Read): WantedDetails => ({
  ...bookOf(group, read),
  printedIsbns: unique(
    read.files.flatMap((file) => file.staged.epub?.printedIsbns ?? []),
  ),
});

const importFolderOf = (key: string) =>
  isInAudiobookFolder(key) ? ("audiobook" as const) : ("ebook" as const);

const coverUrlOf = (key: string) =>
  `/api/v1/uploads/import-batch/cover?key=${encodeURIComponent(key)}`;

export const batchProblemCodes = [
  "duplicate_file",
  "format_exists",
  "unsupported_file",
  "unreadable_file",
  "file_too_large",
  "isbn_taken",
  "not_found",
  "bad_request",
  "validation_failed",
  "conflict",
  "demo_locked",
  "demo_full",
  "internal",
] as const satisfies readonly ErrorCode[];

type BatchProblemCode = (typeof batchProblemCodes)[number];
type Problem = { code: BatchProblemCode; message: string };

const toBatchCode = (code: ErrorCode): BatchProblemCode =>
  (batchProblemCodes as readonly string[]).includes(code)
    ? (code as BatchProblemCode)
    : "internal";

const problemOf = (error: ApiError): Problem => ({
  code: toBatchCode(error.code),
  message: error.message,
});

function proposalOf(
  db: Db,
  match: (wanted: Parameters<ReturnType<typeof createMatcher>>[0]) => Match[],
  group: BatchGroup,
  read: Read,
) {
  const described = bookOf(group, read);
  const { printedIsbns } = wantedOf(group, read);
  const book = { ...described, isbns: ownIsbns(db, described) };
  // A printed ISBN may be another book's, which then has another title.
  const matches = match({
    ...book,
    isbns: [...book.isbns, ...printedIsbns],
  }).filter(
    ({ reason, book: found }) =>
      reason !== "isbn" ||
      found.isbns.some((isbn) => book.isbns.includes(isbn)) ||
      sharesMainTitle(book, found),
  );
  const duplicateOf =
    bookWithFile(
      db,
      "ebook",
      read.files.map((file) => file.staged.sha256),
    ) ?? null;
  const formats = read.files.map((file) => file.staged.format);
  const best = matches.find((found) => isCertainMatch(book.title, found));
  let problem: Problem | null = null;
  if (duplicateOf) {
    problem = {
      code: "duplicate_file",
      message: "This file is already in the library",
    };
  } else if (
    best?.files.some((file) => formats.some((f) => f === file.format))
  ) {
    problem = {
      code: "format_exists",
      message: "The book already has a file of this format",
    };
  }
  return {
    book,
    fromCalibre: read.opf !== null,
    importFolder: importFolderOf(group.key),
    coverUrl:
      group.cover || read.files.some((file) => file.staged.epub?.cover)
        ? coverUrlOf(group.key)
        : null,
    duplicateOf,
    matches,
    proposal: problem
      ? ("skip" as const)
      : best
        ? ("attach" as const)
        : ("new" as const),
    bookId: !problem && best ? best.book.id : null,
    problem,
  };
}

/**
 * What the import folder's e-books would become: for each group, the book
 * the files describe, the books of the library it matches (by ISBN, also one
 * printed in the text, else by title and first author), and a proposal: attach
 * the files to the first certain match, add a new book, or skip it, when the
 * files are in the library already, the match has a file of their format, or
 * they cannot be read.
 * Without a `limit`, all of them.
 */
export async function proposeBatch(
  { db, paths }: Pick<Deps, "db" | "paths">,
  userId: string,
  { cursor, limit = Infinity }: { cursor?: string; limit?: number },
) {
  const [after] = cursor ? decodeCursor(cursor, ["string"]) : [""];
  const groups: BatchGroup[] = [];
  for await (const group of allGroupsAfter(paths, after)) {
    groups.push(group);
    if (groups.length > limit) break;
  }
  const page = toPage(groups, limit, (group) => [group.key]);
  const match = createMatcher(db, userId);
  const items = [];
  for (const group of page.items) {
    const files = group.files.map((path) => ({
      path,
      format: null as Staged["format"] | null,
      size: 0,
    }));
    let read: Read;
    try {
      read = await readGroup(importDirOf(paths, group.key), group);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code === "not_found") continue;
      const name = posix.basename(group.key);
      items.push({
        key: group.key,
        files,
        book: {
          title: name.slice(0, -extname(name).length),
          authors: [],
          isbns: [],
          language: null,
          description: null,
          publishedYear: null,
          series: null,
        },
        fromCalibre: group.opf !== null,
        importFolder: importFolderOf(group.key),
        coverUrl: null,
        duplicateOf: null,
        matches: [],
        proposal: "skip" as const,
        bookId: null,
        problem: problemOf(error),
      });
      continue;
    }
    items.push({
      key: group.key,
      files: read.files.map(({ path, staged }) => ({
        path,
        format: staged.format,
        size: staged.size,
      })),
      ...proposalOf(db, match, group, read),
    });
  }
  return { items, nextCursor: page.nextCursor };
}

/**
 * The cover the group brings: Calibre's image, else the first EPUB's own.
 * 400 `invalid_image` for anything but JPEG, PNG, WebP and GIF.
 */
export async function batchCover(paths: ImportDirs, key: string) {
  const importDir = importDirOf(paths, key);
  const group = await findGroup(paths, key);
  let bytes: Uint8Array | null = null;
  if (group.cover) {
    bytes = new Uint8Array(await readFile(join(importDir, group.cover)));
  } else {
    for (const path of group.files) {
      if (!/\.epub$/i.test(path)) continue;
      const { staged } = (
        await readGroup(importDir, { ...group, files: [path] })
      ).files[0] as Read["files"][number];
      bytes = staged.epub?.cover ?? null;
      if (bytes) break;
    }
  }
  if (!bytes) return null;
  const type = imageTypeOf(bytes);
  if (!type) {
    throw new ApiError(400, "invalid_image", "The cover is not an image");
  }
  return { bytes, type };
}

/**
 * What the catalogues say about the group's book, for a client to show and to
 * send back as `details`. 502 `metadata_unavailable` when they do not answer.
 */
export async function lookUpGroup(
  { db, paths, config }: Pick<Deps, "db" | "paths" | "config">,
  userId: string,
  key: string,
) {
  const group = await findGroup(paths, key);
  const read = await readGroup(importDirOf(paths, key), group);
  const catalogues = resolveCatalogues(db, config.catalogues);
  const found = await findDetails(catalogues, wantedOf(group, read));
  if (found === "unavailable") {
    throw new ApiError(
      502,
      "metadata_unavailable",
      "No metadata source could be reached",
    );
  }
  const match = createMatcher(db, userId);
  const shown = (candidate: Candidate) =>
    withGuesses(db, catalogues, match, candidate);
  return {
    foundBy: found.foundBy,
    match: found.match && shown(found.match),
    candidates: found.candidates.map(shown),
    doubtfulIsbns: found.doubtfulIsbns,
  };
}

/** Removes the group's files that went into the library, and what is left empty. */
async function removeImported(
  importDir: string,
  group: BatchGroup,
  stored: string[],
) {
  const done = stored.length === group.files.length;
  const leftovers = done
    ? [group.opf, group.cover].filter((path) => path !== null)
    : [];
  for (const path of [...stored, ...leftovers]) {
    await rm(join(importDir, path), { force: true });
  }
  let folder = group.folder;
  while (folder !== "" && folder !== ".") {
    const removed = await rmdir(join(importDir, folder)).then(
      () => true,
      () => false,
    );
    if (!removed) break;
    folder = posix.dirname(folder);
  }
}

/**
 * A new book's details as the client showed them, such as what the catalogues
 * say about its ISBN; they take the place of what the files say.
 */
export type BatchDetails = {
  title: string;
  /** In place of the files', which may be wrong. */
  isbns?: string[];
  subtitle?: string | null;
  authors?: string[];
  narrators?: string[];
  description?: string | null;
  pageCount?: number | null;
  publishedYear?: number | null;
  language?: string | null;
  seriesName?: string;
  seriesPosition?: number | null;
  /** A cover found by a lookup; downloaded in place of the files' own. */
  coverUrl?: string | null;
  sources?: SourceName[];
};

export type BatchChoice =
  | { key: string; action: "new"; details?: BatchDetails }
  | { key: string; action: "attach"; bookId: string };

/**
 * What the catalogues surely know about the book, to fill what its files leave
 * out; nothing when they do not know it or cannot be reached. A book with
 * neither ISBN nor author is not looked up: its title may be the name of a
 * file that is nobody else's business.
 */
async function lookupOf(
  catalogues: Deps["config"]["catalogues"],
  wanted: WantedDetails,
) {
  const { isbns, printedIsbns, authors } = wanted;
  if (![...isbns, ...printedIsbns, ...authors].length) return null;
  try {
    const found = await findDetails(catalogues, wanted);
    return found === "unavailable" ? null : found;
  } catch (error) {
    console.warn(`Lookup of ${wanted.title} for the import failed: ${error}`);
    return null;
  }
}

async function storeCoverFile(
  { db, paths }: Pick<Deps, "db" | "paths">,
  bookId: string,
  file: string,
) {
  try {
    await saveCover(db, paths, bookId, new Uint8Array(await readFile(file)));
  } catch (error) {
    console.warn(`Cover for book ${bookId} not stored: ${error}`);
  }
}

/**
 * Adds one group of the import folder: as a new book, described by the
 * details the client sends, else by its files completed by a catalogue
 * lookup, or to a book of the library. Each file goes in on its own and leaves
 * the import folder once it is stored; a file that fails stays there. Returns
 * the book's id.
 */
export async function importGroup(
  deps: Pick<Deps, "db" | "paths" | "clock" | "config">,
  userId: string,
  choice: BatchChoice,
) {
  const { db, paths, clock } = deps;
  const catalogues = resolveCatalogues(db, deps.config.catalogues);
  const importDir = importDirOf(paths, choice.key);
  const group = await findGroup(paths, choice.key);
  const read = await readGroup(importDir, group);
  for (const { staged } of read.files) {
    assertNotInLibrary(db, "ebook", [staged.sha256]);
  }

  let bookId: string;
  let lookup: Candidate | null = null;
  if (choice.action === "attach") {
    bookId = findBook(db, choice.bookId).id;
    for (const { staged } of read.files) {
      assertFormatFree(db, bookId, staged.format);
    }
  } else if (choice.details) {
    const { coverUrl, sources, isbns, ...details } = choice.details;
    bookId = createBook(
      db,
      userId,
      {
        ...details,
        isbns: isbns ?? ownIsbns(db, bookOf(group, read)),
        sources: sources ?? [],
      },
      clock,
    );
    if (coverUrl) {
      await storeCoverFromUrl(db, paths, catalogues, bookId, coverUrl);
    }
    if (group.cover && !findBook(db, bookId).coverPath) {
      await storeCoverFile(deps, bookId, join(importDir, group.cover));
    }
  } else {
    const book = bookOf(group, read);
    const found = await lookupOf(catalogues, wantedOf(group, read));
    lookup = found?.match ?? null;
    const printed = found?.foundBy === "printed_isbn" ? lookup?.isbn13 : null;
    const wrong = lookup ? found?.doubtfulIsbns.map(({ isbn }) => isbn) : [];
    const isbns = ownIsbns(db, book).filter((isbn) => !wrong?.includes(isbn));
    bookId = createBook(
      db,
      userId,
      {
        title: book.title,
        authors: book.authors.length ? book.authors : (lookup?.authors ?? []),
        isbns: printed ? unique([...isbns, printed]) : isbns,
        language: book.language ?? lookup?.language ?? null,
        description: book.description ?? lookup?.description ?? null,
        publishedYear: book.publishedYear ?? lookup?.publishedYear ?? null,
        pageCount: lookup?.pageCount ?? null,
        ...(book.series
          ? {
              seriesName: book.series.name,
              seriesPosition: book.series.position,
            }
          : {}),
        sources: lookup?.sources ?? [],
      },
      clock,
    );
    if (group.cover) {
      await storeCoverFile(deps, bookId, join(importDir, group.cover));
    }
  }

  const stored: string[] = [];
  try {
    for (const { path, staged } of read.files) {
      // A book without a cover takes the first EPUB's.
      await storeEbook(db, paths, clock, userId, bookId, staged);
      stored.push(path);
    }
  } catch (error) {
    if (choice.action === "new" && stored.length === 0) {
      // A book created only to hold the files must not stay behind without them.
      await deleteBookIfUnreferenced(db, paths, bookId);
    }
    await removeImported(importDir, group, stored);
    throw error;
  }
  if (lookup?.coverUrl && !findBook(db, bookId).coverPath) {
    await storeCoverFromUrl(db, paths, catalogues, bookId, lookup.coverUrl);
  }
  await removeImported(importDir, group, stored);
  return bookId;
}

/** Adds the chosen groups one after another; one that fails stays where it is. */
export async function importBatch(
  deps: Pick<Deps, "db" | "paths" | "clock" | "config">,
  userId: string,
  choices: BatchChoice[],
) {
  const results = [];
  for (const choice of choices) {
    try {
      const bookId = await importGroup(deps, userId, choice);
      results.push({ key: choice.key, bookId, error: null });
    } catch (error) {
      if (!(error instanceof ApiError)) {
        console.error(`Import of ${choice.key} failed:`, error);
      }
      results.push({
        key: choice.key,
        bookId: null,
        error:
          error instanceof ApiError
            ? problemOf(error)
            : {
                code: "internal" as const,
                message: "The file could not be added",
              },
      });
    }
  }
  return results;
}
