import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, readlinkSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { and, eq, ne } from "drizzle-orm";
import { fsErrorCode } from "../../api/errors.ts";
import type { Paths } from "../../config.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import { deleteMeta, metaWithPrefix, setMeta } from "../../db/meta.ts";
import { audioTrack, bookFile } from "../../db/schema.ts";
import {
  allFilesIn,
  caseless,
  hashFile,
  isOnDisk,
  isSameEntry,
  isWithin,
  removeEmptyFolders,
  removeEmptyParents,
} from "./common.ts";
import { movePath } from "./move.ts";

export type FileMove = { from: string; to: string };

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
  /**
   * Where the new e-book goes; removed when the change is undone. Null for
   * one that only moves, and for an audiobook, which has `moves`.
   */
  target: string | null;
  /**
   * Only in entries of versions that moved an audiobook as one folder: where
   * the target came from, relative to the same root, and the file's name when
   * only that one file of a folder (the import folder) went to the target.
   * Undoing moves a complete target back there instead of deleting it.
   */
  origin?: { path: string; file?: string };
  /** Where the current file or folder was moved, and where it came from. */
  aside: { path: string; from: string } | null;
  /**
   * An audiobook's files, each of which may be the only copy: undoing takes
   * them back. They move after the aside, and out of it when the audiobook
   * only gets other names.
   */
  moves?: FileMove[];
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
      await removeEmptyParents(root, path);
      return restored;
    },
    async finish() {
      if (!aside) return;
      await rm(join(root, aside.path), { recursive: true, force: true }).catch(
        () => {},
      );
      if (aside.from !== path) await removeEmptyParents(root, aside.from);
    },
  };
}

/** Whether two files have the same bytes, or two links the same target. */
async function isCopy(a: string, b: string) {
  const [one, other] = [lstatSync(a), lstatSync(b)];
  if (one.isSymbolicLink() && other.isSymbolicLink()) {
    return readlinkSync(a) === readlinkSync(b);
  }
  if (!one.isFile() || !other.isFile()) return false;
  return (await hashFile(a)).sha256 === (await hashFile(b)).sha256;
}

/**
 * Takes the file at `path` back to where it came from. False, and nothing
 * done, when another file has that name now.
 */
async function takeBack(path: string, origin: string) {
  if (!isOnDisk(path)) return true;
  if (isOnDisk(origin) && !isSameEntry(path, origin)) {
    // A move to another disk deletes the original last, so both can be there.
    if (!(await isCopy(path, origin))) return false;
    try {
      // Not deleted, as on a disk that numbers no files both may be one file.
      await rename(path, origin);
    } catch (error) {
      if (fsErrorCode(error) !== "EXDEV") throw error;
      await rm(path);
    }
    return true;
  }
  await mkdir(dirname(origin), { recursive: true });
  await movePath(path, origin);
  return true;
}

/**
 * Puts the aside back. Its old folder may be there again, with files that
 * another program wrote meanwhile: then its files go in there one by one, and
 * it fails when one of them has a name that is taken.
 */
async function restoreAside(
  root: string,
  aside: { path: string; from: string },
) {
  const [stored, place] = [join(root, aside.path), join(root, aside.from)];
  if (!isOnDisk(place)) {
    await mkdir(dirname(place), { recursive: true });
    await movePath(stored, place);
    return;
  }
  const files = lstatSync(stored).isDirectory()
    ? await allFilesIn(stored)
    : [""];
  for (const file of files) {
    await takeBack(join(stored, file), join(place, file));
  }
  await removeEmptyFolders(root, aside.path);
  if (isOnDisk(stored)) {
    throw new Error(`${aside.from} has other files of the same names`);
  }
}

/**
 * Tells of a path whether a later change, which is committed, stored something
 * there: another e-book, or another audiobook with all that lies in its folder.
 */
function storedSince(
  db: Db,
  { root, fileId, aside }: Pick<PendingReplace, "root" | "fileId" | "aside">,
) {
  const others = db
    .select({ path: bookFile.path })
    .from(bookFile)
    .where(
      and(
        root === "audiobook"
          ? eq(bookFile.format, "audio")
          : ne(bookFile.format, "audio"),
        fileId === null ? undefined : ne(bookFile.id, fileId),
      ),
    )
    .all()
    .map(({ path }) => caseless(path));
  // With an aside, its own rows have the names of before, and a new file may
  // have the same.
  const own =
    fileId === null || aside
      ? []
      : db
          .select({ path: audioTrack.path })
          .from(audioTrack)
          .where(eq(audioTrack.fileId, fileId))
          .all()
          .map(({ path }) => path);
  return (path: string) =>
    own.includes(path) ||
    others.some((other) => isWithin(caseless(path), other));
}

/** Takes an audiobook's files back; without its aside, nothing has moved yet. */
async function undoMoves(
  db: Db,
  root: string,
  key: string,
  entry: PendingReplace & { moves: FileMove[] },
) {
  const { aside, moves } = entry;
  if (aside && !isOnDisk(join(root, aside.path))) return;
  const isStoredSince = storedSince(db, entry);
  for (const { from, to } of moves) {
    if (isStoredSince(to)) continue;
    // One that stays is not ours: the original is still where it was.
    await takeBack(join(root, to), join(root, from));
    await removeEmptyParents(root, to);
  }
  if (!aside) return;
  // From here on, what has a new name may be an old file that had it before.
  setMeta(db, key, JSON.stringify({ ...entry, moves: [] }));
  await restoreAside(root, aside);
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
 * Whether nothing of an audiobook's change is there, as while its folder is
 * not mounted. The aside may be the only copy then, and without its entry it
 * would be deleted once the folder is back.
 */
function isGone(root: string, { aside, moves = [] }: PendingReplace) {
  const known = aside
    ? [aside.path, aside.from]
    : moves.flatMap(({ from, to }) => [from, to]);
  return known.length > 0 && !known.some((path) => isOnDisk(join(root, path)));
}

/**
 * Undoes an uncommitted change: what went to the target goes, and the aside
 * returns to where it came from. A target that is the aside's origin while
 * the aside is not there yet still holds the current file and stays.
 */
async function undo(db: Db, root: string, key: string, entry: PendingReplace) {
  const { target, origin, aside, moves } = entry;
  if (entry.root === "audiobook" && isGone(root, entry)) {
    throw new Error(`none of its files are in ${root}`);
  }
  if (moves) return undoMoves(db, root, key, { ...entry, moves });

  const asideThere = aside !== null && existsSync(join(root, aside.path));
  if (
    target !== null &&
    (asideThere || target !== aside?.from) &&
    !storedSince(db, entry)(target)
  ) {
    await removeTarget(root, target, origin);
  }
  if (aside && asideThere) {
    await mkdir(dirname(join(root, aside.from)), { recursive: true });
    await rename(join(root, aside.path), join(root, aside.from));
  }
  for (const path of [target, aside?.path]) {
    if (path !== null && path !== undefined) {
      await removeEmptyParents(root, path);
    }
  }
}

/**
 * Undoes what an earlier change of the audiobook could not undo, before the
 * next change: a start later on would take that one's files for the earlier's.
 */
export async function undoPending(db: Db, root: string, fileId: string) {
  for (const { key, entry } of pendingEntries(db)) {
    if (entry?.root !== "audiobook" || entry.fileId !== fileId) continue;
    if (isGone(root, entry)) continue;
    await undo(db, root, key, entry);
    clearPending(db, key);
  }
}

/**
 * Moves an audiobook's files, after the current ones stepped aside, and has
 * `commit` store the change. When anything fails, every file goes back; the
 * folders this leaves empty are for the caller, who holds their names.
 */
export async function moveFiles(
  db: Db,
  root: string,
  change: {
    fileId: string | null;
    aside: PendingReplace["aside"];
    moves: FileMove[];
  },
  commit: (tx: DbOrTx) => void,
) {
  const { aside, moves } = change;
  const entry = { root: "audiobook", target: null, ...change } as const;
  // Recorded first: a stop before the commit is undone at the next start.
  const pending = recordPending(db, entry);
  const begun: FileMove[] = [];
  try {
    if (aside) await movePath(join(root, aside.from), join(root, aside.path));
    for (const move of moves) {
      const [from, to] = [join(root, move.from), join(root, move.to)];
      if (isOnDisk(to) && !isSameEntry(from, to)) {
        throw new Error(`Another file has the name ${move.to}`);
      }
      begun.push(move);
      await mkdir(dirname(to), { recursive: true });
      await movePath(from, to);
    }
    if (aside && moves.some(({ from }) => isWithin(from, aside.path))) {
      // The aside is deleted after the commit, with what came in meanwhile.
      const [late] = await allFilesIn(join(root, aside.path));
      if (late) throw new Error(`${late} came into ${aside.from} meanwhile`);
    }
    db.transaction((tx) => {
      commit(tx);
      clearPending(tx, pending);
    });
  } catch (error) {
    await undo(db, root, pending, { ...entry, moves: begun }).then(
      () => clearPending(db, pending),
      (failure) =>
        console.warn(
          `Audiobook not put back, which the next start tries again: ${failure}`,
        ),
    );
    throw error;
  }
  if (aside) {
    await rm(join(root, aside.path), { recursive: true, force: true }).catch(
      () => {},
    );
  }
}

const namesIn = (folder: string) =>
  readdir(folder, { withFileTypes: true }).catch(() => []);

/** Deletes the entries of `folder` whose names match `pattern`, but those in `kept`. */
async function removeMatching(
  folder: string,
  pattern: RegExp,
  kept = new Set<string>(),
) {
  for (const entry of await namesIn(folder)) {
    if (pattern.test(entry.name) && !kept.has(entry.name)) {
      await rm(join(folder, entry.name), { recursive: true, force: true });
    }
  }
}

/** `folder` and the folders below it, without following links. */
async function foldersIn(folder: string): Promise<string[]> {
  const found = [folder];
  for (const entry of await namesIn(folder)) {
    if (entry.isDirectory() && !entry.name.startsWith(".")) {
      found.push(...(await foldersIn(join(folder, entry.name))));
    }
  }
  return found;
}

const isAnyTrackMissing = (db: Db, audiobookDir: string) =>
  db
    .select({ path: audioTrack.path })
    .from(audioTrack)
    .all()
    .some(({ path }) => !existsSync(join(audiobookDir, path)));

/** What the log says is back, or gone, after a change was undone. */
function undoneFiles({ target, aside, moves = [] }: PendingReplace) {
  if (aside) return `restored ${aside.from}`;
  if (target !== null) return `removed ${target}`;
  const more = moves.length > 1 ? ` and ${moves.length - 1} more` : "";
  return `restored ${moves[0]?.from}${more}`;
}

/**
 * Brings the stored files back in line with the database after a stop in
 * the middle of a change: every pending change is undone, and asides of
 * committed changes, temporary e-book files and partial cross-device copies
 * are deleted. A change that cannot be undone keeps its entry and its aside for
 * the next start, and an audiobook's aside without an entry stays while a track
 * is missing. Runs at startup, before the server takes requests.
 */
export async function recoverReplacements(
  db: Db,
  paths: Pick<Paths, "ebookDir" | "audiobookDir">,
) {
  const roots = { ebook: paths.ebookDir, audiobook: paths.audiobookDir };
  const kept = new Set<string>();
  for (const { key, entry } of pendingEntries(db)) {
    if (entry === null) {
      console.warn(`Unreadable pending replacement ${key} dropped`);
    } else {
      try {
        await undo(db, roots[entry.root], key, entry);
      } catch (error) {
        console.warn(
          `Interrupted ${entry.root} replacement not undone, which the next start tries again: ${error}`,
        );
        if (entry.aside) kept.add(basename(entry.aside.path));
        continue;
      }
      console.log(
        `Interrupted ${entry.root} replacement undone: ${undoneFiles(entry)}`,
      );
    }
    clearPending(db, key);
  }

  // What is left belongs to changes that committed, or is a copy made to be
  // deleted. A power cut can take an entry with it, though, or the moves that
  // a commit relies on: an aside may be the only copy while a track is missing.
  const asides = (await namesIn(paths.audiobookDir))
    .map(({ name }) => name)
    .filter((name) => audiobookAsideName.test(name) && !kept.has(name));
  if (asides.length > 0 && isAnyTrackMissing(db, paths.audiobookDir)) {
    console.warn(
      `Kept ${asides.join(", ")} in ${paths.audiobookDir}, which may hold the missing files of an audiobook`,
    );
    for (const aside of asides) kept.add(aside);
  }
  await removeMatching(paths.audiobookDir, audiobookAsideName, kept);
  for (const folder of await foldersIn(paths.audiobookDir)) {
    await removeMatching(folder, movingName);
  }
  for (const folder of await foldersIn(paths.ebookDir)) {
    await removeMatching(folder, ebookAsideName, kept);
    await removeMatching(folder, temporaryName);
  }
}
