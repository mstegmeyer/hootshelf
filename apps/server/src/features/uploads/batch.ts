import type { Dirent } from "node:fs";
import { readdir, readFile, rm, rmdir, stat } from "node:fs/promises";
import { extname, join, posix } from "node:path";
import { ApiError, type ErrorCode, fsErrorCode } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import type { Deps } from "../../deps.ts";
import { isAudioFile } from "../audiobooks/read.ts";
import { saveCover } from "../books/covers.ts";
import { EpubError, type PackageMetadata, readOpf } from "../books/epub.ts";
import { findBook } from "../books/find.ts";
import { createMatcher, type Match } from "../books/matches.ts";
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
import { downloadCover, lookupIsbn } from "../metadata/service.ts";
import type { Candidate, SourceName } from "../metadata/source.ts";
import { imageTypeOf } from "./image-type.ts";

// E-books in the import folder, added many at once. A folder with a
// `metadata.opf` is a book of a Calibre library: its e-books are one book,
// described by that file and pictured by its `cover.jpg`. Elsewhere, e-books
// of the same name (`Dune.epub`, `Dune.pdf`) are one book.

/** E-books of the import folder that become one book. */
export type BatchGroup = {
  /** The first file's path in the import folder, which names the group. */
  key: string;
  /** Paths in the import folder, `/`-separated. */
  files: string[];
  folder: string;
  /** Calibre's `metadata.opf`. */
  opf: string | null;
  /** Calibre's cover image. */
  cover: string | null;
};

const isEbookName = (name: string) => /\.(epub|pdf)$/i.test(name);
const isCoverName = (name: string) => /^cover\.(jpe?g|png|webp)$/i.test(name);
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The groups of e-books in the import folder, in name order. Hidden entries
 * are left out, and so is a folder that holds audio files, which is an
 * audiobook's, with everything below it.
 */
export async function batchGroups(importDir: string): Promise<BatchGroup[]> {
  const groups: BatchGroup[] = [];
  const walk = async (folder: string) => {
    const entries = await readdir(join(importDir, folder), {
      withFileTypes: true,
    }).catch(() => [] as Dirent[]);
    const visible = entries.filter((entry) => !entry.name.startsWith("."));
    const files = visible
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort(byName);
    // Single audio files at the top are audiobooks of their own.
    if (folder !== "" && files.some(isAudioFile)) return;
    const at = (name: string) => (folder ? `${folder}/${name}` : name);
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
    const folders = visible
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort(byName);
    for (const name of folders) await walk(at(name));
  };
  await walk("");
  return groups.sort((a, b) => byName(a.key, b.key));
}

const groupNotFound = () =>
  new ApiError(404, "not_found", "Not in the import folder");

async function findGroup(importDir: string, key: string) {
  const group = (await batchGroups(importDir)).find((g) => g.key === key);
  if (!group) throw groupNotFound();
  return group;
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
  const book = bookOf(group, read);
  const matches = match(book);
  const duplicateOf =
    bookWithFile(
      db,
      "ebook",
      read.files.map((file) => file.staged.sha256),
    ) ?? null;
  const formats = read.files.map((file) => file.staged.format);
  const [best] = matches;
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
 * the files describe, the books of the library it matches (by ISBN, else by
 * title and first author), and a proposal: attach the files to the first
 * match, add a new book, or skip it, when the files are in the library
 * already, the match has a file of their format, or they cannot be read.
 */
export async function proposeBatch(
  { db, paths }: Pick<Deps, "db" | "paths">,
  userId: string,
) {
  const match = createMatcher(db, userId);
  const items = [];
  for (const group of await batchGroups(paths.importDir)) {
    const files = group.files.map((path) => ({
      path,
      format: null as Staged["format"] | null,
      size: 0,
    }));
    let read: Read;
    try {
      read = await readGroup(paths.importDir, group);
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
  return items;
}

/**
 * The cover the group brings: Calibre's image, else the first EPUB's own.
 * 400 `invalid_image` for anything but JPEG, PNG, WebP and GIF.
 */
export async function batchCover(importDir: string, key: string) {
  const group = await findGroup(importDir, key);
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
  subtitle?: string | null;
  authors?: string[];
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
 * A catalogue's answer for the files' first ISBN, to fill what they leave
 * out; none when the catalogues do not know it or cannot be reached.
 */
async function lookupOf(
  catalogues: Deps["config"]["catalogues"],
  isbns: string[],
): Promise<Candidate | null> {
  const [isbn] = isbns;
  if (!isbn) return null;
  try {
    const found = await lookupIsbn(catalogues, isbn);
    return typeof found === "string" ? null : found;
  } catch (error) {
    console.warn(`Lookup of ${isbn} for the import failed: ${error}`);
    return null;
  }
}

async function storeCoverFrom(
  { db, paths, config }: Pick<Deps, "db" | "paths" | "config">,
  bookId: string,
  from: { file: string } | { url: string },
) {
  try {
    const bytes =
      "file" in from
        ? new Uint8Array(await readFile(from.file))
        : (
            await downloadCover(
              resolveCatalogues(db, config.catalogues),
              from.url,
            )
          ).bytes;
    await saveCover(db, paths, bookId, bytes);
  } catch (error) {
    console.warn(`Cover for book ${bookId} not stored: ${error}`);
  }
}

/**
 * Adds one group of the import folder: as a new book, described by the
 * details the client sends, else by its files completed by a catalogue
 * lookup of their ISBN, or to a book of the
 * library. Each file goes in on its own and leaves the import folder once it
 * is stored; a file that fails stays there. Returns the book's id.
 */
export async function importGroup(
  deps: Pick<Deps, "db" | "paths" | "clock" | "config">,
  userId: string,
  choice: BatchChoice,
) {
  const { db, paths, clock } = deps;
  const group = await findGroup(paths.importDir, choice.key);
  const read = await readGroup(paths.importDir, group);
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
    const { coverUrl, sources, ...details } = choice.details;
    bookId = createBook(
      db,
      userId,
      { ...details, isbns: bookOf(group, read).isbns, sources: sources ?? [] },
      clock,
    );
    if (coverUrl) await storeCoverFrom(deps, bookId, { url: coverUrl });
    if (group.cover && !findBook(db, bookId).coverPath) {
      await storeCoverFrom(deps, bookId, {
        file: join(paths.importDir, group.cover),
      });
    }
  } else {
    const book = bookOf(group, read);
    lookup = await lookupOf(
      resolveCatalogues(db, deps.config.catalogues),
      book.isbns,
    );
    bookId = createBook(
      db,
      userId,
      {
        title: book.title,
        authors: book.authors.length ? book.authors : (lookup?.authors ?? []),
        isbns: book.isbns,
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
      await storeCoverFrom(deps, bookId, {
        file: join(paths.importDir, group.cover),
      });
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
    await removeImported(paths.importDir, group, stored);
    throw error;
  }
  if (lookup?.coverUrl && !findBook(db, bookId).coverPath) {
    await storeCoverFrom(deps, bookId, { url: lookup.coverUrl });
  }
  await removeImported(paths.importDir, group, stored);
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
