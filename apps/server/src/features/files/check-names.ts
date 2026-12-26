import { existsSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import type { FilePatterns } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { deleteMeta, getMeta, setMeta } from "../../db/meta.ts";
import { book, bookFile } from "../../db/schema.ts";
import type { Deps } from "../../deps.ts";
import { audiobookTurn, planAudiobook } from "../audiobooks/store.ts";
import { getFilePatterns } from "../file-patterns/service.ts";
import { bookNames, freeEbookPath } from "./names.ts";
import { syncFiles } from "./service.ts";
import { inTurn } from "./turns.ts";

/** Of an audiobook in several files, the first that changes, tracks before others. */
export type Move = {
  bookId: string;
  kind: "ebook" | "audiobook";
  from: string;
  to: string;
};

/** "1" while every book is known to be in its place. */
const checkedKey = "files.names_checked";

const bookExists = (db: Db, bookId: string) =>
  db.select({ id: book.id }).from(book).where(eq(book.id, bookId)).get() !==
  undefined;

/** `gone` is the first of its files that is not there. */
type Found = Move & { gone: string | undefined };

const filesOfBook = (db: Db, bookId: string) =>
  db.select().from(bookFile).where(eq(bookFile.bookId, bookId)).all();

async function ebookMoves(
  db: Db,
  paths: Paths,
  bookId: string,
  patterns: FilePatterns,
) {
  const found: Found[] = [];
  for (const { id, path, format } of filesOfBook(db, bookId)) {
    if (format === "audio") continue;
    const to = freeEbookPath(
      db,
      paths,
      bookNames(db, bookId),
      patterns.ebook,
      format,
      { id, path },
    );
    if (to === path) continue;
    const gone = existsSync(join(paths.ebookDir, path)) ? undefined : path;
    found.push({ bookId, kind: "ebook", from: path, to, gone });
  }
  return found;
}

async function audiobookMoves(
  db: Db,
  audiobookDir: string,
  bookId: string,
  patterns: FilePatterns,
): Promise<Found[]> {
  const file = filesOfBook(db, bookId).find(({ format }) => format === "audio");
  if (!file) return [];
  const { tracks, moves } = await planAudiobook(
    db,
    audiobookDir,
    file,
    patterns,
  );
  const first = moves.find(({ from, to }) => from !== to);
  if (!first) return [];
  const gone = tracks.find(
    ({ path }) => !existsSync(join(audiobookDir, path)),
  )?.path;
  return [{ bookId, kind: "audiobook", ...first, gone }];
}

type Look = {
  isStopped?: () => boolean;
  /**
   * Waits for each book's turns, so that the files of one being stored or
   * moved are seen where they end up.
   */
  takesTurns?: boolean;
  onFailure?: (bookId: string, error: unknown) => void;
};

type Missing = Pick<Move, "bookId" | "kind"> & { gone: string };

/** `findMoves`, with the books that could not be looked at or miss something. */
async function scan(
  db: Db,
  paths: Paths,
  patterns: FilePatterns,
  bookIds?: string[],
  { isStopped, takesTurns, onFailure }: Look = {},
) {
  const moves: Move[] = [];
  const missing: Missing[] = [];
  const failed: string[] = [];
  const turn = <T>(key: string, work: () => Promise<T>) =>
    takesTurns ? inTurn(key, work) : work();
  // Not from `book_file`: the first file of a book may be on its way in.
  const ids =
    bookIds ??
    db
      .select({ id: book.id })
      .from(book)
      .all()
      .map((row) => row.id);
  for (const bookId of ids) {
    await setImmediate();
    if (isStopped?.()) break;
    try {
      const found = [
        ...(await turn(bookId, () => ebookMoves(db, paths, bookId, patterns))),
        ...(await turn(audiobookTurn(bookId), () =>
          audiobookMoves(db, paths.audiobookDir, bookId, patterns),
        )),
      ];
      for (const { gone, ...move } of found) {
        if (gone) missing.push({ bookId, kind: move.kind, gone });
        else moves.push(move);
      }
    } catch (error) {
      if (!bookExists(db, bookId)) continue;
      onFailure?.(bookId, error);
      failed.push(bookId);
    }
  }
  return { moves, missing, failed };
}

/**
 * The files that `patterns` would move, without moving or holding anything, so
 * that books which would get the same place are all told it. An estimate, which
 * waits for no book and passes over one it cannot look at or that misses
 * something.
 */
export async function findMoves(
  db: Db,
  paths: Paths,
  patterns: FilePatterns,
): Promise<Move[]> {
  return (await scan(db, paths, patterns)).moves;
}

type State = {
  /** The books still to be looked at. */
  queued: Set<string> | "all" | null;
  run: Promise<void> | null;
  moving: { done: number; total: number } | null;
  notMoved: number;
  /** The last run ended early, so `notMoved` says nothing about it. */
  isUnfinished: boolean;
  stopped: boolean;
};

const states = new WeakMap<Db, State>();

function stateOf(db: Db) {
  let state = states.get(db);
  if (!state) {
    state = {
      queued: null,
      run: null,
      moving: null,
      notMoved: 0,
      isUnfinished: false,
      stopped: false,
    };
    states.set(db, state);
  }
  return state;
}

/** What a run has found out about the books it could not bring in line. */
type Trouble = {
  /** An error was the last thing that happened to them. */
  failed: Set<string>;
  /** To be looked at once more, to count what is left of them. */
  unsure: Set<string>;
  /** Already in the server's log. */
  logged: Set<string>;
};

function logOnce(
  { logged }: Trouble,
  bookId: string,
  what: string,
  error: unknown,
) {
  if (!logged.has(bookId)) {
    console.warn(`Files of book ${bookId} ${what}: ${error}`);
  }
  logged.add(bookId);
}

/** With more, their folder is likely to be away, and one line says it. */
const maxNamedMissing = 10;

function logMissing(paths: Paths, missing: Missing[], trouble: Trouble) {
  for (const [kind, name, folder] of [
    ["ebook", "e-books", paths.ebookDir],
    ["audiobook", "audiobooks", paths.audiobookDir],
  ] as const) {
    const files = missing.filter((file) => file.kind === kind);
    if (files.length > maxNamedMissing) {
      console.warn(
        `${files.length} ${name} not moved, as files of theirs are missing in ${folder}`,
      );
      continue;
    }
    for (const { bookId, gone } of files) {
      logOnce(trouble, bookId, "not moved", `${join(folder, gone)} is missing`);
    }
  }
}

const lookForRun = (state: State, trouble: Trouble): Look => ({
  isStopped: () => state.stopped,
  takesTurns: true,
  onFailure: (bookId, error) =>
    logOnce(trouble, bookId, "not looked at", error),
});

/**
 * Moves the files of the books to their places. Twice, as a name with a number
 * may have become free once every other book has moved.
 */
async function bringInLine(
  { db, paths }: Pick<Deps, "db" | "paths">,
  state: State,
  bookIds: string[] | undefined,
  trouble: Trouble,
) {
  const { failed, unsure } = trouble;
  const look = lookForRun(state, trouble);
  const skipped = new Set<string>();
  const fail = (bookId: string) => {
    failed.add(bookId);
    unsure.add(bookId);
    skipped.add(bookId);
  };
  for (let time = 0; time < 2; time++) {
    const found = await scan(db, paths, getFilePatterns(db), bookIds, look);
    found.failed.forEach(fail);
    for (const { bookId } of found.missing) unsure.add(bookId);

    const filesOf = new Map<string, number>();
    for (const { bookId } of found.moves) {
      if (skipped.has(bookId)) continue;
      filesOf.set(bookId, (filesOf.get(bookId) ?? 0) + 1);
    }
    const moving = state.moving as NonNullable<State["moving"]>;
    for (const count of filesOf.values()) moving.total += count;

    for (const [bookId, count] of filesOf) {
      await setImmediate();
      if (state.stopped) return;
      try {
        const { missing } = await syncFiles(db, paths, bookId);
        failed.delete(bookId);
        if (missing > 0) unsure.add(bookId);
      } catch (error) {
        if (bookExists(db, bookId)) {
          logOnce(trouble, bookId, "not moved", error);
          fail(bookId);
        }
      }
      moving.done += count;
    }
  }
}

async function run(deps: Pick<Deps, "db" | "paths">, state: State) {
  const { db, paths } = deps;
  const trouble: Trouble = {
    failed: new Set(),
    unsure: new Set(),
    logged: new Set(),
  };
  try {
    // The caller, a request among them, goes on before any book is looked at.
    await setImmediate();
    while (!state.stopped) {
      const { queued } = state;
      if (queued) {
        state.queued = null;
        const bookIds = queued === "all" ? undefined : [...queued];
        await bringInLine(deps, state, bookIds, trouble);
        continue;
      }
      const left = await scan(
        db,
        paths,
        getFilePatterns(db),
        [...trouble.unsure],
        lookForRun(state, trouble),
      );
      // Books asked for during that look are part of this run.
      if (state.queued || state.stopped) continue;
      logMissing(paths, left.missing, trouble);
      state.notMoved =
        left.moves.length + left.missing.length + left.failed.length;
      state.isUnfinished = false;
      if (state.notMoved === 0 && trouble.failed.size === 0) {
        setMeta(db, checkedKey, "1");
      }
      return;
    }
  } catch (error) {
    state.isUnfinished = true;
    console.warn(`File names not checked: ${error}`);
  } finally {
    state.run = null;
    state.moving = null;
  }
}

/**
 * Brings the files of the books, all of them when left out, to their places in
 * the background. Books asked for during a run are added to it.
 */
export function queueNameCheck(
  deps: Pick<Deps, "db" | "paths">,
  bookIds?: string[],
) {
  const { db } = deps;
  const state = stateOf(db);
  // Without a run, a missing key is what an unfinished one left.
  const isAll = !bookIds || (!state.run && getMeta(db, checkedKey) !== "1");
  deleteMeta(db, checkedKey);
  if (isAll) state.queued = "all";
  else if (state.queued !== "all") {
    state.queued = new Set([...(state.queued ?? []), ...bookIds]);
  }
  if (state.run || state.stopped) return;
  state.moving = { done: 0, total: 0 };
  state.run = run(deps, state);
}

/**
 * Brings the files of a book to their places after an edit, which is saved by
 * now and does not fail with them: what cannot be moved is logged, and tried
 * again by the run under way or else at the next start.
 */
export async function moveAfterEdit(
  deps: Pick<Deps, "db" | "paths">,
  bookId: string,
) {
  const { db, paths } = deps;
  try {
    await syncFiles(db, paths, bookId);
  } catch (error) {
    if (!bookExists(db, bookId)) throw error;
    console.warn(`Files of book ${bookId} not moved: ${error}`);
    if (stateOf(db).run) queueNameCheck(deps, [bookId]);
    else deleteMeta(db, checkedKey);
  }
}

/** `notMoved` is of the last run that finished since the server started. */
export function nameCheckStatus(db: Db) {
  const { moving, notMoved } = stateOf(db);
  return { moving: moving && { ...moving }, notMoved };
}

export const isNameCheckUnfinished = (db: Db) => stateOf(db).isUnfinished;

export function nameCheckSettled(db: Db): Promise<void> {
  return stateOf(db).run ?? Promise.resolve();
}

/** Goes through all books when the last check did not get to the end. */
export function resumeNameCheck(deps: Pick<Deps, "db" | "paths">) {
  stateOf(deps.db).stopped = false;
  if (getMeta(deps.db, checkedKey) !== "1") queueNameCheck(deps);
}

/** Ends the run after the book it is at, and starts no further one. */
export function stopNameCheck(db: Db) {
  stateOf(db).stopped = true;
  return nameCheckSettled(db);
}
