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
import {
  audiobookMissing,
  audiobookTurn,
  planAudiobook,
} from "../audiobooks/store.ts";
import { getFilePatterns } from "../file-patterns/service.ts";
import { bookNames, freeEbookPath } from "./names.ts";
import { syncFiles } from "./service.ts";
import { inTurn } from "./turns.ts";

/** An audiobook in several files is told by its first track. */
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

type Found = Move & { fileId: string; isMissing: boolean };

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
    const isMissing = !existsSync(join(paths.ebookDir, path));
    found.push({
      bookId,
      kind: "ebook",
      from: path,
      to,
      fileId: id,
      isMissing,
    });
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
  const [first] = moves;
  if (!first || moves.every(({ from, to }) => from === to)) return [];
  const isMissing = audiobookMissing(audiobookDir, tracks);
  return [{ bookId, kind: "audiobook", ...first, fileId: file.id, isMissing }];
}

/** `findMoves`, with the books that could not be looked at or miss something. */
async function scan(
  db: Db,
  paths: Paths,
  patterns: FilePatterns,
  bookIds: string[] | undefined,
  isStopped: () => boolean = () => false,
) {
  const moves: Move[] = [];
  const missing: { bookId: string; fileId: string }[] = [];
  const failed: string[] = [];
  const ids =
    bookIds ??
    db
      .selectDistinct({ id: bookFile.bookId })
      .from(bookFile)
      .all()
      .map((row) => row.id);
  for (const bookId of ids) {
    await setImmediate();
    if (isStopped()) break;
    try {
      // In the book's turns, so that no file is looked at halfway through a move.
      const found = [
        ...(await inTurn(bookId, () =>
          ebookMoves(db, paths, bookId, patterns),
        )),
        ...(await inTurn(audiobookTurn(bookId), () =>
          audiobookMoves(db, paths.audiobookDir, bookId, patterns),
        )),
      ];
      for (const { fileId, isMissing, ...move } of found) {
        if (isMissing) missing.push({ bookId, fileId });
        else moves.push(move);
      }
    } catch (error) {
      if (!bookExists(db, bookId)) continue;
      console.warn(`Files of book ${bookId} not looked at: ${error}`);
      failed.push(bookId);
    }
  }
  return { moves, missing, failed };
}

/**
 * The files that `patterns` would move, without moving or holding anything, so
 * that books which would get the same place are all told it. `missing` has the
 * ids of the files that would move but are gone, or partly.
 */
export async function findMoves(
  db: Db,
  paths: Paths,
  patterns: FilePatterns,
  bookIds?: string[],
): Promise<{ moves: Move[]; missing: string[] }> {
  const { moves, missing } = await scan(db, paths, patterns, bookIds);
  return { moves, missing: missing.map(({ fileId }) => fileId) };
}

type State = {
  /** The books still to be looked at. */
  queued: Set<string> | "all" | null;
  run: Promise<void> | null;
  moving: { done: number; total: number } | null;
  notMoved: number;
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
};

/**
 * Moves the files of the books to their places. Twice, as a name with a number
 * may have become free once every other book has moved.
 */
async function bringInLine(
  { db, paths }: Pick<Deps, "db" | "paths">,
  state: State,
  bookIds: string[] | undefined,
  { failed, unsure }: Trouble,
) {
  const isStopped = () => state.stopped;
  const skipped = new Set<string>();
  const fail = (bookId: string) => {
    failed.add(bookId);
    unsure.add(bookId);
    skipped.add(bookId);
  };
  for (let time = 0; time < 2; time++) {
    const found = await scan(
      db,
      paths,
      getFilePatterns(db),
      bookIds,
      isStopped,
    );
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
      if (isStopped()) return;
      try {
        const { missing } = await syncFiles(db, paths, bookId);
        failed.delete(bookId);
        if (missing > 0) unsure.add(bookId);
      } catch (error) {
        if (bookExists(db, bookId)) {
          console.warn(`Files of book ${bookId} not moved: ${error}`);
          fail(bookId);
        }
      }
      moving.done += count;
    }
  }
}

async function run(deps: Pick<Deps, "db" | "paths">, state: State) {
  const { db, paths } = deps;
  const trouble: Trouble = { failed: new Set(), unsure: new Set() };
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
        () => state.stopped,
      );
      // Books asked for during that look are part of this run.
      if (state.queued || state.stopped) continue;
      state.notMoved =
        left.moves.length + left.missing.length + left.failed.length;
      if (state.notMoved === 0 && trouble.failed.size === 0) {
        setMeta(db, checkedKey, "1");
      }
      return;
    }
  } catch (error) {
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

/** `notMoved` is of the last run that finished since the server started. */
export function nameCheckStatus(db: Db) {
  const { moving, notMoved } = stateOf(db);
  return { moving: moving && { ...moving }, notMoved };
}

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
