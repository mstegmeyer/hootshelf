import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { deleteMeta, metaWithPrefix, setMeta } from "../../db/meta.ts";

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

/** A free name in `folder` for a copy that becomes `<folder>/…` when complete. */
export const movingPath = (folder: string) =>
  join(folder, `.moving-${randomUUID()}`);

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

/** Removes the folder that held `path` when nothing else is left in it. */
async function removeEmptyParent(root: string, path: string) {
  const folder = dirname(join(root, path));
  if (folder === root) return;
  await rmdir(folder).catch(() => {});
}

/**
 * Undoes an uncommitted change: what went to the target goes, and the aside
 * returns to where it came from. A target that is the aside's origin while
 * the aside is not there yet still holds the current file and stays.
 */
async function undo(root: string, { target, aside }: PendingReplace) {
  const asideThere = aside !== null && existsSync(join(root, aside.path));
  if (target !== null && (asideThere || target !== aside?.from)) {
    await rm(join(root, target), { recursive: true, force: true });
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

  // What is left belongs to changes that committed, or holds no only copy.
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
