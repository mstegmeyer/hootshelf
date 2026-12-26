import { existsSync, lstatSync, readlinkSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { eq, ne } from "drizzle-orm";
import { fsErrorCode } from "../../api/errors.ts";
import type { Db } from "../../db/client.ts";
import { setMeta } from "../../db/meta.ts";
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
import type { FileMove, PendingReplace } from "./replacements.ts";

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
    throw new Error(
      `${aside.from} has other files of the same names, and ours are kept in ${stored}`,
    );
  }
}

const trackPaths = (db: Db, fileId: string) =>
  db
    .select({ path: audioTrack.path })
    .from(audioTrack)
    .where(eq(audioTrack.fileId, fileId))
    .all()
    .map(({ path }) => path);

/** The paths that the change's own row can only have from a later change. */
function ownSince(
  db: Db,
  root: PendingReplace["root"],
  fileId: string,
  aside: PendingReplace["aside"],
) {
  if (root === "ebook") {
    // Until the change is committed, the row names the file that stepped aside.
    const row = db
      .select({ path: bookFile.path })
      .from(bookFile)
      .where(eq(bookFile.id, fileId))
      .get();
    return row && aside && row.path !== aside.from ? [row.path] : [];
  }
  // With an aside, the tracks have the names of before, and a new file may
  // have the same.
  return aside ? [] : trackPaths(db, fileId);
}

/**
 * Tells of a path whether a later change, which is committed, stored something
 * there: another e-book, or another audiobook with all that lies in its folder.
 * With `orBelow`, also whether it did so somewhere in a folder of that path.
 */
function storedSince(
  db: Db,
  folder: string,
  { root, fileId, aside }: Pick<PendingReplace, "root" | "fileId" | "aside">,
) {
  const others = db
    .select({ id: bookFile.id, format: bookFile.format, path: bookFile.path })
    .from(bookFile)
    .where(fileId === null ? undefined : ne(bookFile.id, fileId))
    .all()
    .map((row) => ({ ...row, caseless: caseless(row.path) }));
  const own = fileId === null ? [] : ownSince(db, root, fileId, aside);

  // E-books and audiobooks can share a folder, which shows by their files.
  const isHere = ({ id, format, path }: (typeof others)[number]) =>
    (format === "audio") === (root === "audiobook") ||
    [path, ...trackPaths(db, id)].some((file) => {
      const stats = lstatSync(join(folder, file), { throwIfNoEntry: false });
      return stats !== undefined && !stats.isDirectory();
    });
  return (path: string, orBelow = false) => {
    const name = caseless(path);
    return (
      own.includes(path) ||
      others.some(
        (other) =>
          (isWithin(name, other.caseless) ||
            (orBelow && isWithin(other.caseless, name))) &&
          isHere(other),
      )
    );
  };
}

const isTaken = (
  root: string,
  { path, from }: { path: string; from: string },
) =>
  new Error(
    `${from} belongs to something else now, and what was there is kept as ${join(root, path)}`,
  );

/** Takes an audiobook's files back; without its aside, nothing has moved yet. */
async function undoMoves(
  db: Db,
  root: string,
  key: string,
  entry: PendingReplace & { moves: FileMove[] },
) {
  const { aside, moves } = entry;
  if (aside && !isOnDisk(join(root, aside.path))) return;
  const isStoredSince = storedSince(db, root, entry);
  for (const { from, to } of moves) {
    if (isStoredSince(to)) continue;
    // One that stays is not ours: the original is still where it was.
    await takeBack(join(root, to), join(root, from));
    await removeEmptyParents(root, to);
  }
  if (!aside) return;
  // From here on, what has a new name may be an old file that had it before.
  setMeta(db, key, JSON.stringify({ ...entry, moves: [] }));
  if (isStoredSince(aside.from)) throw isTaken(root, aside);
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
 * Whether nothing of a change is there, as while the root's folder is not
 * mounted. The aside may be the only copy then, and without its entry it
 * would be deleted once the folder is back.
 */
export function isGone(root: string, { aside, moves = [] }: PendingReplace) {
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
export async function undo(
  db: Db,
  root: string,
  key: string,
  entry: PendingReplace,
) {
  const { target, origin, aside, moves } = entry;
  if (isGone(root, entry)) {
    throw new Error(`none of its files are in ${root}`);
  }
  if (moves) return undoMoves(db, root, key, { ...entry, moves });

  const isStoredSince = storedSince(db, root, entry);
  const asideThere =
    aside !== null &&
    isOnDisk(join(root, aside.path)) &&
    !isStoredSince(aside.path);
  if (
    target !== null &&
    (asideThere || target !== aside?.from) &&
    !isStoredSince(target, true)
  ) {
    await removeTarget(root, target, origin);
  }
  if (
    asideThere &&
    (isStoredSince(aside.from) ||
      !(await takeBack(join(root, aside.path), join(root, aside.from))))
  ) {
    throw isTaken(root, aside);
  }
  for (const path of [target, aside?.path]) {
    if (path !== null && path !== undefined) {
      await removeEmptyParents(root, path);
    }
  }
}
