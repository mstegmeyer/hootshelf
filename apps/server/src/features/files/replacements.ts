import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { ne } from "drizzle-orm";
import type { Paths } from "../../config.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import { deleteMeta, metaWithPrefix, setMeta } from "../../db/meta.ts";
import { audioTrack, bookFile } from "../../db/schema.ts";
import {
  allFilesIn,
  caseless,
  isOnDisk,
  isSameEntry,
  isSystemFile,
  isWithin,
  removeEmptyParents,
  removeIfEmpty,
} from "./common.ts";
import { movePath } from "./move.ts";
import { isSameFolder, reservedFolders } from "./names.ts";
import { isGone, undo } from "./undo.ts";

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

/**
 * Undoes what an earlier change of the stored file, an e-book or an audiobook,
 * could not undo, before the next change: a start later on would take that
 * one's files for the earlier's.
 */
export async function undoPending(db: Db, root: string, fileId: string) {
  for (const { key, entry } of pendingEntries(db)) {
    if (entry?.fileId !== fileId || isGone(root, entry)) continue;
    await undo(db, root, key, entry);
    clearPending(db, key);
  }
}

/**
 * Forgets what `undoPending` skipped, as none of its files were there, once a
 * later change is committed: they can lie at the same places now. One with an
 * aside stays, as the aside may come back with its disk.
 */
function forgetSkipped(tx: DbOrTx, fileId: string) {
  for (const { key, entry } of pendingEntries(tx)) {
    if (entry?.fileId === fileId && !entry.aside) clearPending(tx, key);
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
      if (change.fileId !== null) forgetSkipped(tx, change.fileId);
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

const entriesIn = (folder: string) =>
  readdir(folder, { withFileTypes: true }).catch(() => []);

/** Deletes those `names` in `folder` that match `pattern`. */
async function removeMatching(
  folder: string,
  names: string[],
  pattern: RegExp,
) {
  for (const name of names.filter((name) => pattern.test(name))) {
    await rm(join(folder, name), { recursive: true, force: true });
  }
}

/**
 * Deletes the asides among the `names` in `folder` but those in `kept`. They
 * belong to changes that committed. A power cut can take an entry with it,
 * though, or the moves that a commit relies on: an aside may be the only copy
 * while a file is missing, which is only looked up when there is one.
 */
async function removeAsides(
  folder: string,
  names: string[],
  pattern: RegExp,
  kept: Set<string>,
  isFileMissing: () => boolean,
) {
  const asides = names.filter((name) => pattern.test(name) && !kept.has(name));
  if (asides.length === 0) return;
  if (isFileMissing()) {
    console.warn(
      `Kept ${asides.join(", ")} in ${folder}, which may hold the missing files of a book`,
    );
    return;
  }
  for (const name of asides) {
    await rm(join(folder, name), { recursive: true, force: true });
  }
}

/** A disk or a NAS has such folders at its top, which it can need although they are empty. */
const systemFolder = /^([@#$]|lost\+found$)/;

/** Whether the folder is one that the server makes for books, and so may remove. */
function isForBooks(root: string, folder: string, paths: Paths) {
  const [top = ""] = folder.split("/");
  return (
    folder !== "" &&
    !reservedFolders.includes(caseless(top)) &&
    !systemFolder.test(top) &&
    !Object.values(paths).some(
      (path) => path !== null && isSameFolder(path, join(root, folder)),
    )
  );
}

/**
 * Has `clean` delete what a stop left in `folder` and those below it, without
 * following links, and removes the ones that are empty: a stop right after a
 * commit leaves the folder that the files had before. Whether `folder` is gone.
 */
async function cleanFolders(
  root: string,
  paths: Paths,
  clean: (folder: string, names: string[]) => Promise<void>,
  folder = "",
): Promise<boolean> {
  const entries = await entriesIn(join(root, folder));
  let mayBeEmpty = true;
  for (const entry of entries) {
    const isFolder = entry.isDirectory();
    if (isSystemFile(isFolder ? `${entry.name}/` : entry.name)) continue;
    // What `clean` deletes is hidden, too.
    if (entry.name.startsWith(".")) continue;
    const path = join(folder, entry.name);
    const isGone = isFolder && (await cleanFolders(root, paths, clean, path));
    if (!isGone) mayBeEmpty = false;
  }
  await clean(
    join(root, folder),
    entries.map(({ name }) => name),
  );
  return (
    mayBeEmpty &&
    isForBooks(root, folder, paths) &&
    (await removeIfEmpty(root, folder))
  );
}

const isAnyTrackMissing = (db: Db, audiobookDir: string) =>
  db
    .select({ path: audioTrack.path })
    .from(audioTrack)
    .all()
    .some(({ path }) => !existsSync(join(audiobookDir, path)));

/** Whether an e-book is missing in `folder`, where its aside would be too. */
const isEbookMissing = (db: Db, ebookDir: string, folder: string) =>
  db
    .select({ path: bookFile.path })
    .from(bookFile)
    .where(ne(bookFile.format, "audio"))
    .all()
    .some(
      ({ path }) =>
        caseless(dirname(join(ebookDir, path))) === caseless(folder) &&
        !existsSync(join(ebookDir, path)),
    );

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
 * committed changes, temporary e-book files, partial cross-device copies and
 * empty folders are deleted. A change that cannot be undone keeps its entry
 * and its aside for the next start, and an aside without an entry stays while a
 * file is missing that it may be. Runs at startup, before the server takes
 * requests.
 */
export async function recoverReplacements(db: Db, paths: Paths) {
  const { ebookDir, audiobookDir } = paths;
  const roots = { ebook: ebookDir, audiobook: audiobookDir };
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

  await removeAsides(
    audiobookDir,
    (await entriesIn(audiobookDir)).map(({ name }) => name),
    audiobookAsideName,
    kept,
    () => isAnyTrackMissing(db, audiobookDir),
  );
  await cleanFolders(audiobookDir, paths, (folder, names) =>
    removeMatching(folder, names, movingName),
  );
  await cleanFolders(ebookDir, paths, async (folder, names) => {
    await removeAsides(folder, names, ebookAsideName, kept, () =>
      isEbookMissing(db, ebookDir, folder),
    );
    await removeMatching(folder, names, temporaryName);
  });
}
