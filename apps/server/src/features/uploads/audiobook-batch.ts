import { readFile, rmdir } from "node:fs/promises";
import { basename, join, posix } from "node:path";
import { isCertainMatch } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Db } from "../../db/client.ts";
import { bookIdentifier } from "../../db/schema.ts";
import type { Deps } from "../../deps.ts";
import {
  type AudioGroup,
  audioGroupsAfter,
  findAudioGroup,
} from "../audiobooks/groups.ts";
import { coverOf } from "../audiobooks/read.ts";
import { coverImageIn, readStaged } from "../audiobooks/staged.ts";
import { storeAudiobook } from "../audiobooks/store.ts";
import {
  type AudiobookDetails,
  describeAudiobook,
} from "../audiobooks/tags.ts";
import { findBook } from "../books/find.ts";
import { createMatcher, type Match, ownIsbns } from "../books/matches.ts";
import {
  createBook,
  deleteBookIfUnreferenced,
  fillNarrators,
} from "../books/service.ts";
import { assertFormatFree } from "../files/common.ts";
import { imageTypeOf } from "./image-type.ts";

// Audiobooks in the import folder, added many at once.

export const audiobookProblemCodes = [
  "duplicate_file",
  "format_exists",
  "unreadable_file",
  "mixed_folder",
  "crowded_folder",
  "changed",
  "not_found",
  "conflict",
  "demo_locked",
  "demo_full",
  "internal",
] as const;

type Problem = {
  code: (typeof audiobookProblemCodes)[number];
  message: string;
};

/** What to do with an item, and how many files of what size it had when listed. */
export type AudiobookChoice = { key: string; files: number; size: number } & (
  | { action: "new" }
  | { action: "attach"; bookId: string }
);

const sizeOf = ({ files }: AudioGroup) =>
  files.reduce((sum, file) => sum + file.size, 0);

const hasChanged = (group: AudioGroup, seen: AudiobookChoice) =>
  group.files.length !== seen.files || sizeOf(group) !== seen.size;

const changed: Problem = {
  code: "changed",
  message: "The files have changed since they were listed",
};

function problemOf(error: ApiError): Problem {
  const code = audiobookProblemCodes.find((known) => known === error.code);
  return { code: code ?? "internal", message: error.message };
}

/** Why the group can be no audiobook, whatever the library holds. */
function problemOfGroup({ kind, files }: AudioGroup): Problem | null {
  if (kind === "mixed") {
    return {
      code: "mixed_folder",
      message: "The files are of several audiobooks",
    };
  }
  if (kind === "crowded") {
    return {
      code: "crowded_folder",
      message: "Other books lie beside the audiobook's files",
    };
  }
  if (files.some((file) => file.tags === null)) {
    return { code: "unreadable_file", message: "A file could not be read" };
  }
  return null;
}

function bookOf({ key, kind, areDiscs, files }: AudioGroup): AudiobookDetails {
  const name = basename(key);
  const fallback = kind === "file" ? posix.parse(name).name : name;
  const tags = kind === "mixed" ? null : files[0]?.tags;
  if (tags) {
    return describeAudiobook(tags, fallback, files.length, areDiscs);
  }
  return {
    title: fallback,
    subtitle: null,
    authors: [],
    narrators: [],
    publishedYear: null,
    language: null,
    isbn13: null,
    series: null,
  };
}

const coverUrlOf = (key: string) =>
  `/api/v1/uploads/import-audiobooks/cover?key=${encodeURIComponent(key)}`;

async function hasCover(importDir: string, { key, kind, files }: AudioGroup) {
  if (files.some((file) => file.tags?.hasPicture)) return true;
  return (
    kind === "folder" && (await coverImageIn(join(importDir, key))) !== null
  );
}

function proposalOf(group: AudioGroup, title: string, matches: Match[]) {
  const best = matches.find((found) => isCertainMatch(title, found));
  let problem = problemOfGroup(group);
  if (!problem && best?.files.some((file) => file.format === "audio")) {
    problem = {
      code: "format_exists",
      message: "The book already has an audiobook",
    };
  }
  if (problem) return { proposal: "skip" as const, bookId: null, problem };
  return best
    ? { proposal: "attach" as const, bookId: best.book.id, problem }
    : { proposal: "new" as const, bookId: null, problem };
}

/**
 * What the import folder's audiobooks would become, by their tags alone:
 * whether the library has the same files shows only when one is added.
 */
export async function proposeAudiobooks(
  { db, paths }: Pick<Deps, "db" | "paths">,
  userId: string,
  { cursor, limit }: { cursor?: string; limit: number },
) {
  const [after] = cursor ? decodeCursor(cursor, ["string"]) : [""];
  const groups: AudioGroup[] = [];
  for await (const group of audioGroupsAfter(paths.importDir, after)) {
    groups.push(group);
    if (groups.length > limit) break;
  }
  const page = toPage(groups, limit, (group) => [group.key]);
  const match = createMatcher(db, userId);
  const items = [];
  for (const group of page.items) {
    const { key, files } = group;
    const book = bookOf(group);
    const isbns = ownIsbns(db, {
      ...book,
      isbns: book.isbn13 ? [book.isbn13] : [],
    });
    const matches = group.kind === "mixed" ? [] : match({ ...book, isbns });
    items.push({
      key,
      files: files.length,
      size: sizeOf(group),
      duration: files.reduce(
        (sum, file) => sum + (file.tags?.duration ?? 0),
        0,
      ),
      book,
      coverUrl: (await hasCover(paths.importDir, group))
        ? coverUrlOf(key)
        : null,
      matches,
      ...proposalOf(group, book.title, matches),
    });
  }
  return { items, nextCursor: page.nextCursor };
}

/** The picture in the audiobook's files, else the cover image beside them. */
export async function audiobookCover(importDir: string, key: string) {
  const { kind, files } = await findAudioGroup(importDir, key);
  const pictured = files.find((file) => file.tags?.hasPicture);
  let bytes = pictured ? await coverOf(join(importDir, pictured.path)) : null;
  if (!bytes && kind === "folder") {
    const image = await coverImageIn(join(importDir, key));
    bytes = image ? new Uint8Array(await readFile(image)) : null;
  }
  if (!bytes) return null;
  const type = imageTypeOf(bytes);
  if (!type) {
    throw new ApiError(400, "invalid_image", "The cover is not an image");
  }
  return { bytes, type };
}

async function removeEmptyFoldersAbove(importDir: string, key: string) {
  let folder = posix.dirname(key);
  while (folder !== ".") {
    const removed = await rmdir(join(importDir, folder)).then(
      () => true,
      () => false,
    );
    if (!removed) return;
    folder = posix.dirname(folder);
  }
}

const isTaken = (db: Db, isbn13: string) =>
  db
    .select({ bookId: bookIdentifier.bookId })
    .from(bookIdentifier)
    .where(eq(bookIdentifier.isbn13, isbn13))
    .get() !== undefined;

async function importAudiobook(
  { db, paths, clock }: Pick<Deps, "db" | "paths" | "clock">,
  userId: string,
  choice: AudiobookChoice,
  group: AudioGroup,
): Promise<string | Problem> {
  const staged = await readStaged(db, {
    name: basename(group.key),
    path: join(paths.importDir, group.key),
    single: group.kind === "file",
  });
  // Reading takes long enough for files to grow or arrive that are still being
  // copied.
  if (hasChanged(await findAudioGroup(paths.importDir, group.key), choice)) {
    return changed;
  }
  let bookId: string;
  if (choice.action === "attach") {
    bookId = findBook(db, choice.bookId).id;
    assertFormatFree(db, bookId, "audio");
  } else {
    const { series, isbn13, ...book } = bookOf(group);
    const isFree = isbn13 !== null && !isTaken(db, isbn13);
    bookId = createBook(
      db,
      userId,
      {
        ...book,
        isbns: isFree ? [isbn13] : [],
        ...(series && {
          seriesName: series.name,
          seriesPosition: series.position,
        }),
        sources: [],
      },
      clock,
    );
  }
  try {
    await storeAudiobook(db, paths, clock, userId, bookId, staged);
    fillNarrators(db, bookId, staged.candidate.narrators);
  } catch (error) {
    if (choice.action === "new") {
      // A book created only to hold the files must not stay behind without them.
      await deleteBookIfUnreferenced(db, paths, bookId);
    }
    throw error;
  }
  await removeEmptyFoldersAbove(paths.importDir, group.key);
  return bookId;
}

/** Adds the chosen audiobooks one after another; one that fails stays where it is. */
export async function importAudiobooks(
  deps: Pick<Deps, "db" | "paths" | "clock">,
  userId: string,
  choices: AudiobookChoice[],
) {
  const results: {
    key: string;
    bookId: string | null;
    error: Problem | null;
  }[] = [];
  for (const choice of choices) {
    const { key } = choice;
    try {
      const group = await findAudioGroup(deps.paths.importDir, key);
      const result =
        problemOfGroup(group) ??
        (hasChanged(group, choice)
          ? changed
          : await importAudiobook(deps, userId, choice, group));
      results.push(
        typeof result === "string"
          ? { key, bookId: result, error: null }
          : { key, bookId: null, error: result },
      );
    } catch (error) {
      const isKnown = error instanceof ApiError;
      if (!isKnown) console.error(`Import of ${key} failed:`, error);
      results.push({
        key,
        bookId: null,
        error: isKnown
          ? problemOf(error)
          : { code: "internal", message: "The audiobook could not be added" },
      });
    }
  }
  return results;
}
