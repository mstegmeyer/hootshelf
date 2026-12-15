import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { deleteMeta, metaWithPrefix, setMeta } from "../../db/meta.ts";
import { removeEmptyParent } from "./common.ts";
import { movePath } from "./move.ts";

/**
 * A change of stored files that is not committed yet. Paths are relative to
 * the root's folder (`EBOOK_DIR` or `AUDIOBOOK_DIR`). The entry is written
 * before the first file operation and deleted in the transaction that
 * commits the change, or after a rollback has put the files back, so an
 * entry found at startup means the change never committed.
 */
export type PendingReplace = {
  root: "ebook" | "audiobook";
  /** The `book_file` row the change is for; null while adding a new one. */
  fileId: string | null;
  /** Where the new file or folder goes; removed when the change is undone. */
  target: string | null;
  /**
   * Set when the target was moved in, not copied, so it may be the only copy:
   * where it came from, relative to the same root, and the file's name when
   * only that one file of a folder (the import folder) went to the target.
   * Undoing moves a complete target back there instead of deleting it.
   */
  origin?: { path: string; file?: string };
  /** Where the current file or folder was moved, and where it came from. */
  aside: { path: string; from: string } | null;
};

const keyPrefix = "pending_replace:";
const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const audiobookAsideName = new RegExp(`^\\.replaced-${uuid}$`);
const ebookAsideName = new RegExp(`^\\.replaced-${uuid}\\.tmp$`);
const temporaryName = new RegExp(`^\\.${uuid}\\.tmp$`);
const movingName = new RegExp(`^\\.moving-${uuid}$`);

/** A free name at the top of `AUDIOBOOK_DIR` for an audiobook stepping aside. */
export const audiobookAside = () => `.replaced-${randomUUID()}`;

/** A free name beside the e-book at `path` for it to step aside to. */
export const ebookAside = (path: string) =>
  join(dirname(path), `.replaced-${randomUUID()}.tmp`);

/** A free name in `folder` for a temporary e-book file. */
export const temporaryPath = (folder: string) =>
  join(folder, `.${randomUUID()}.tmp`);

/** Records a change before its first file operation; returns its key. */
export function recordPending(
  db: Pick<Db, "select" | "insert">,
  entry: PendingReplace,
): string {
  const key = `${keyPrefix}${randomUUID()}`;
  setMeta(db, key, JSON.stringify(entry));
  return key;
}

/** Forgets a change: committed, or rolled back with its files in place. */
export function clearPending(db: Pick<Db, "delete">, key: string) {
  deleteMeta(db, key);
}

/** The changes still pending, with their keys; null for one unreadable. */
export const pendingEntries = (db: Pick<Db, "select">) =>
  metaWithPrefix(db, keyPrefix).map(({ key, value }) => {
    try {
      return { key, entry: JSON.parse(value) as PendingReplace };
    } catch {
      return { key, entry: null };
    }
  });

/**
 * Puts a new file or folder at `path`, with the current one moved aside first
 * when there is one. `undo` puts both back and says whether it could; `finish`,
 * after the commit, deletes the aside.
 */
export function createSwapper(options: {
  root: string;
  path: string;
  aside: PendingReplace["aside"];
  place: () => Promise<() => Promise<void>>;
  cleanupUnplaced?: () => Promise<void>;
}) {
  const { root, path, aside, place, cleanupUnplaced } = options;
  let asideMoved = false;
  let undoPlace: (() => Promise<void>) | undefined;
  return {
    async run() {
      if (aside) {
        await movePath(join(root, aside.from), join(root, aside.path));
        asideMoved = true;
      }
      undoPlace = await place();
    },
    async undo() {
      let restored = true;
      const failed = () => {
        restored = false;
      };
      if (undoPlace) await undoPlace().catch(failed);
      else await cleanupUnplaced?.().catch(() => {});
      if (aside && asideMoved) {
        await movePath(join(root, aside.path), join(root, aside.from)).catch(
          failed,
        );
      }
      await removeEmptyParent(root, path);
      return restored;
    },
    async finish() {
      if (!aside) return;
      await rm(join(root, aside.path), { recursive: true, force: true }).catch(
        () => {},
      );
      if (aside.from !== path) await removeEmptyParent(root, aside.from);
    },
  };
}

/**
 * Removes what went to `target`, but a moved target that is complete goes
 * back to its origin: a folder or file shows under its real name only when
 * whole, so one that exists is the only copy and the origin holds at most
 * what a cross-device move had not deleted yet. A target that does not exist
 * leaves the origin untouched.
 */
async function removeTarget(
  root: string,
  target: string,
  origin: PendingReplace["origin"],
) {
  const moved = origin?.file ? join(target, origin.file) : target;
  if (origin && existsSync(join(root, moved))) {
    const back = origin.file ? join(origin.path, origin.file) : origin.path;
    await rm(join(root, back), { recursive: true, force: true });
    await mkdir(dirname(join(root, back)), { recursive: true });
    await movePath(join(root, moved), join(root, back));
  }
  await rm(join(root, target), { recursive: true, force: true });
}

/**
 * Undoes an uncommitted change: what went to the target goes, and the aside
 * returns to where it came from. A target that is the aside's origin while
 * the aside is not there yet still holds the current file and stays.
 */
async function undo(root: string, { target, origin, aside }: PendingReplace) {
  const asideThere = aside !== null && existsSync(join(root, aside.path));
  if (target !== null && (asideThere || target !== aside?.from)) {
    await removeTarget(root, target, origin);
  }
  if (aside && asideThere) {
    await mkdir(dirname(join(root, aside.from)), { recursive: true });
    await rename(join(root, aside.path), join(root, aside.from));
  }
  for (const path of [target, aside?.path]) {
    if (path !== null && path !== undefined) {
      await removeEmptyParent(root, path);
    }
  }
}

const namesIn = (folder: string) =>
  readdir(folder, { withFileTypes: true }).catch(() => []);

/** Deletes the entries of `folder` whose names match `pattern`. */
async function removeMatching(folder: string, pattern: RegExp) {
  for (const entry of await namesIn(folder)) {
    if (pattern.test(entry.name)) {
      await rm(join(folder, entry.name), { recursive: true, force: true });
    }
  }
}

/** `folder` and the folders below it, down to `depth` levels. */
async function foldersIn(folder: string, depth: number): Promise<string[]> {
  const found = [folder];
  if (depth === 0) return found;
  for (const entry of await namesIn(folder)) {
    if (entry.isDirectory() && !entry.name.startsWith(".")) {
      found.push(...(await foldersIn(join(folder, entry.name), depth - 1)));
    }
  }
  return found;
}

/**
 * Brings the stored files back in line with the database after a stop in
 * the middle of a change: every pending change is undone, and asides of
 * committed changes, temporary e-book files and partial cross-device copies
 * are deleted. Runs at startup, before the server takes requests.
 */
export async function recoverReplacements(
  db: Db,
  paths: Pick<Paths, "ebookDir" | "audiobookDir">,
) {
  const roots = { ebook: paths.ebookDir, audiobook: paths.audiobookDir };
  for (const { key, entry } of pendingEntries(db)) {
    if (entry === null) {
      console.warn(`Unreadable pending replacement ${key} dropped`);
    } else {
      await undo(roots[entry.root], entry);
      const what = entry.aside
        ? `restored ${entry.aside.from}`
        : `removed ${entry.target}`;
      console.log(`Interrupted ${entry.root} replacement undone: ${what}`);
    }
    clearPending(db, key);
  }

  // What is left belongs to changes that committed, or is a copy made to be deleted (a moved audiobook
  // was put back by its entry's origin above).
  await removeMatching(paths.audiobookDir, audiobookAsideName);
  for (const folder of await foldersIn(paths.ebookDir, 1)) {
    if (folder === paths.ebookDir) continue;
    await removeMatching(folder, ebookAsideName);
    await removeMatching(folder, temporaryName);
  }
  for (const folder of await foldersIn(paths.audiobookDir, 2)) {
    await removeMatching(folder, movingName);
  }
}
