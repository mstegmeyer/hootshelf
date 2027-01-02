import { existsSync, lstatSync } from "node:fs";
import { rm } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import type { FilePatterns } from "@hootshelf/core";
import { and, asc, eq, inArray } from "drizzle-orm";
import { throwConstraintConflict } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Paths } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { audioChapter, audioTrack, book, bookFile } from "../../db/schema.ts";
import { saveCover } from "../books/covers.ts";
import { findBook } from "../books/find.ts";
import { assertNotBeyondEnd } from "../books/length-check.ts";
import { getFilePatterns } from "../file-patterns/service.ts";
import {
  allFilesIn,
  assertFolderThere,
  assertFormatFree,
  assertNotInLibrary,
  caseless,
  type Expected,
  findFile,
  hashFile,
  isOnDisk,
  isSameEntry,
  removeEmptyFolders,
  removeEmptyParents,
} from "../files/common.ts";
import {
  type AudiobookPlace,
  bookNames,
  type Current,
  holdName,
  placeAudiobook,
} from "../files/names.ts";
import {
  audiobookAside,
  type FileMove,
  moveFiles,
  undoPending,
} from "../files/replacements.ts";
import { inTurn } from "../files/turns.ts";
import { relocateMarks } from "../marks/relocate.ts";
import { copyPath, removeCopies, writeCopies } from "../transcripts/copies.ts";
import { removeTranscript, saveTranscript } from "../transcripts/store.ts";
import { isAudioFile } from "./read.ts";
import { type Staged, stagedCover } from "./staged.ts";

/**
 * Changes to one book's audiobook take turns under this key, and so does
 * sending a track: each finds the files and the catalogue as the one before
 * left them. No turn of another kind is asked for in one.
 */
export const audiobookTurn = (bookId: string) => `audiobook ${bookId}`;

const audioFileOf = (db: Db, bookId: string) =>
  db
    .select()
    .from(bookFile)
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, "audio")))
    .get();

export const tracksOf = (db: Db, fileId: string) =>
  db
    .select()
    .from(audioTrack)
    .where(eq(audioTrack.fileId, fileId))
    .orderBy(asc(audioTrack.position))
    .all();

/** What `folder` holds besides the tracks, all as paths in it. */
async function othersIn(folder: string, tracks: string[]) {
  const files = await allFilesIn(folder);
  const listed = new Set(files);
  const own = new Set(tracks);
  // Renamed by hand, in letters that the disk does not tell apart.
  const relettered = new Set(
    tracks.filter((track) => !listed.has(track)).map(caseless),
  );
  return files.filter(
    (file) => !own.has(file) && !relettered.has(caseless(file)),
  );
}

/**
 * The files below `folder` but those that are another audiobook's by now. The
 * rows do not know it after a database from before a move was restored, but
 * the size of such a file tells.
 */
function withoutOthers(
  db: Db,
  folder: string,
  fileId: string,
  files: string[],
) {
  const sizes = new Map(
    files
      .filter(isAudioFile)
      .map((file) => [file, lstatSync(join(folder, file)).size]),
  );
  const known = db
    .select({ fileId: audioTrack.fileId, size: audioTrack.size })
    .from(audioTrack)
    .where(inArray(audioTrack.size, [...sizes.values()]))
    .all();
  const own = known.filter((track) => track.fileId === fileId);
  const others = known.filter(
    ({ size }) => !own.some((track) => track.size === size),
  );
  return files.filter(
    (file) => !others.some(({ size }) => size === sizes.get(file)),
  );
}

/**
 * Whether what lies at the audiobook's path is its own, to be deleted or moved
 * aside: one of its tracks is there, and no other audiobook's.
 */
async function ownsPlace(
  db: Db,
  audiobookDir: string,
  { id, path }: { id: string; path: string },
) {
  const tracks = tracksOf(db, id).map((track) => track.path);
  if (!tracks.some((track) => isOnDisk(join(audiobookDir, track)))) {
    return false;
  }
  const files = tracks.includes(path)
    ? [path]
    : await allFilesIn(audiobookDir, `${path}/`);
  return withoutOthers(db, audiobookDir, id, files).length === files.length;
}

/** Where `patterns` put the book's audiobook by the names it has now. */
const placeOf = (
  db: Db,
  audiobookDir: string,
  bookId: string,
  tracks: { title: string; path: string }[],
  others: string[],
  patterns: FilePatterns,
  current?: Current,
) =>
  placeAudiobook(
    db,
    audiobookDir,
    bookNames(db, bookId),
    patterns,
    {
      tracks: tracks.map(({ title, path }) => ({
        title,
        ending: extname(path),
      })),
      others,
    },
    current && {
      id: current.id,
      path: current.path,
      tracks: tracksOf(db, current.id).map(({ path }) => path),
    },
  );

/** Moves the files, listed tracks first, to their places. */
const movesTo = (
  { tracks, others }: AudiobookPlace,
  files: string[],
): FileMove[] =>
  [...tracks, ...others].map((to, i) => ({ from: files[i] as string, to }));

/**
 * Carries out `moveFiles` with the names held, the old ones too, as undoing
 * needs them. Call it in the same step as choosing the place.
 */
async function moveWithNames(
  db: Db,
  audiobookDir: string,
  names: string[],
  change: Parameters<typeof moveFiles>[2],
  commit: Parameters<typeof moveFiles>[3],
) {
  const releases = names.map((name) => holdName(audiobookDir, name));
  try {
    await moveFiles(db, audiobookDir, change, commit);
  } catch (error) {
    for (const release of releases) release();
    for (const { to } of change.moves) {
      await removeEmptyParents(audiobookDir, to);
    }
    throw error;
  }
  for (const release of releases) release();
}

/**
 * Puts a staged audiobook into the audiobook folder as the book's audiobook,
 * replacing the book's current one when `replace` is set (its row, and so its
 * id and what refers to it, stays). The book's length becomes the audiobook's.
 */
export function storeAudiobook(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  bookId: string,
  staged: Staged,
  replace = false,
) {
  return inTurn(audiobookTurn(bookId), async () => {
    try {
      await storeInTurn(db, paths, clock, userId, bookId, staged, replace);
    } finally {
      // Also after a failure, which leaves the old audiobook without them.
      const stored = audioFileOf(db, bookId);
      if (stored) await writeCopies(db, paths.audiobookDir, stored.id);
    }
  });
}

async function storeInTurn(
  db: Db,
  paths: Paths,
  clock: Clock,
  userId: string,
  bookId: string,
  staged: Staged,
  replace: boolean,
) {
  const { audiobookDir } = paths;
  const { layout } = staged;
  assertFormatFree(db, bookId, "audio", replace);
  const replaced = audioFileOf(db, bookId);
  if (replaced) {
    await undoPending(db, audiobookDir, replaced.id);
    await removeCopies(db, audiobookDir, replaced.id);
  }
  const cover = findBook(db, bookId).coverPath
    ? null
    : await stagedCover(staged).catch(() => null);
  const files = layout.tracks.map((track) => track.path);
  // What the transcript is read from does not come along: copies are written.
  const read = new Set(staged.transcript?.files);
  const others = staged.single
    ? []
    : (await othersIn(staged.root, files)).filter((file) => !read.has(file));

  const existing = audioFileOf(db, bookId);
  const isInPlace = existing && (await ownsPlace(db, audiobookDir, existing));
  if (existing && !isInPlace) {
    await removeEmptyFolders(audiobookDir, existing.path);
  }
  const place = placeOf(
    db,
    audiobookDir,
    bookId,
    layout.tracks,
    others,
    getFilePatterns(db),
    isInPlace ? existing : existing && { id: existing.id },
  );
  const source = relative(audiobookDir, staged.root);
  // The replaced audiobook steps aside first, so a new one may take its name.
  const aside = isInPlace
    ? { path: audiobookAside(), from: existing.path }
    : null;
  await moveWithNames(
    db,
    audiobookDir,
    [place.path, ...(existing ? [existing.path] : [])],
    {
      fileId: existing?.id ?? null,
      aside,
      moves: movesTo(
        place,
        [...files, ...others].map((file) => join(source, file)),
      ),
    },
    (tx) => {
      assertFormatFree(tx, bookId, "audio", replace);
      assertNotInLibrary(
        tx,
        "audio",
        layout.tracks.map((track) => track.sha256),
        existing?.id,
      );
      // Tracks whose length cannot be read add up to none, not to zero.
      const duration = layout.duration || null;
      assertNotBeyondEnd(tx, bookId, duration);
      const fields = {
        path: place.path,
        size: layout.size,
        sha256: layout.sha256,
        uploadSha256: layout.sha256,
        isProtected: false,
        createdAt: clock.now(),
        createdBy: userId,
      };
      try {
        let fileId: string;
        if (existing) {
          fileId = existing.id;
          tx.update(bookFile).set(fields).where(eq(bookFile.id, fileId)).run();
          tx.delete(audioTrack).where(eq(audioTrack.fileId, fileId)).run();
          tx.delete(audioChapter).where(eq(audioChapter.fileId, fileId)).run();
          removeTranscript(tx, fileId);
        } else {
          fileId = tx
            .insert(bookFile)
            .values({ ...fields, bookId, format: "audio" })
            .returning({ id: bookFile.id })
            .get().id;
        }
        layout.tracks.forEach((track, position) => {
          tx.insert(audioTrack)
            .values({
              ...track,
              path: place.tracks[position] as string,
              fileId,
              position,
            })
            .run();
        });
        layout.chapters.forEach((chapter, position) => {
          tx.insert(audioChapter)
            .values({ ...chapter, fileId, position })
            .run();
        });
        tx.update(book).set({ duration }).where(eq(book.id, bookId)).run();
        if (staged.transcript) {
          const { lines } = staged.transcript;
          saveTranscript(tx, { fileId, createdAt: clock.now(), lines });
        }
      } catch (error) {
        throwConstraintConflict(error, {
          unique: "A conflicting file was added concurrently",
          foreignKey: "The book changed concurrently",
          afterUnique: () => assertFormatFree(tx, bookId, "audio", replace),
        });
      }
    },
  );

  if (existing) await removeEmptyParents(audiobookDir, existing.path);
  await removeRead(staged);
  if (!staged.single) await removeEmptyFolders(audiobookDir, source);
  await relocateMarks(db, paths, bookId, "audio");
  if (cover) {
    try {
      await saveCover(db, paths, bookId, cover);
    } catch (error) {
      console.warn(
        `Cover of the audiobook for book ${bookId} not stored: ${error}`,
      );
    }
  }
}

/** Deletes the files that the transcript was read from, as long as they are as read. */
async function removeRead({ root, transcript }: Staged) {
  if (!transcript) return;
  for (const [i, file] of transcript.files.entries()) {
    const path = join(root, file);
    try {
      if ((await hashFile(path)).sha256 === transcript.sha256[i]) {
        await rm(path);
      }
    } catch (error) {
      console.warn(`${path} not removed: ${error}`);
    }
  }
}

/**
 * What brings a stored audiobook to where `patterns` want it: the place, and a
 * move for each of its files, tracks first, also for one that stays.
 */
export async function planAudiobook(
  db: Db,
  audiobookDir: string,
  file: { id: string; bookId: string; path: string },
  patterns: FilePatterns,
) {
  const tracks = tracksOf(db, file.id);
  const trackPaths = tracks.map((track) => track.path);
  const folder = join(audiobookDir, file.path);
  // Hootshelf's own transcript files do not move: they are written again.
  const copies = new Set(
    tracks
      .filter((track) => track.transcriptSha256 !== null)
      .map((track) => caseless(copyPath(track.path))),
  );
  // The folder of a missing audiobook can be gone altogether.
  const others =
    trackPaths.includes(file.path) || !existsSync(folder)
      ? []
      : withoutOthers(
          db,
          folder,
          file.id,
          (
            await othersIn(
              folder,
              trackPaths.map((path) => path.slice(file.path.length + 1)),
            )
          ).filter((path) => !copies.has(caseless(`${file.path}/${path}`))),
        );
  const place = placeOf(
    db,
    audiobookDir,
    file.bookId,
    tracks,
    others,
    patterns,
    file,
  );
  const moves = movesTo(place, [
    ...trackPaths,
    ...others.map((path) => `${file.path}/${path}`),
  ]);
  return { tracks, place, moves };
}

/**
 * Moves the files of the book's audiobook to where the patterns want them.
 * One that is "kept" was there already, and of one that is "missing" at least
 * a track is gone, so that all of it stays where it is.
 */
export function syncAudiobook(
  db: Db,
  paths: Paths,
  bookId: string,
): Promise<"none" | "kept" | "moved" | "missing"> {
  return inTurn(audiobookTurn(bookId), () => syncInTurn(db, paths, bookId));
}

async function syncInTurn(db: Db, { audiobookDir }: Paths, bookId: string) {
  const file = audioFileOf(db, bookId);
  if (!file) return "none";
  await undoPending(db, audiobookDir, file.id);
  if (audiobookMissing(audiobookDir, tracksOf(db, file.id))) return "missing";

  const plan = () => planAudiobook(db, audiobookDir, file, getFilePatterns(db));
  const planned = await plan();
  if (planned.moves.every(({ from, to }) => from === to)) {
    return movePlanned(db, audiobookDir, file, planned);
  }
  await removeCopies(db, audiobookDir, file.id);
  try {
    // Planned again, as a file edited by hand is an ordinary one now.
    return await movePlanned(db, audiobookDir, file, await plan());
  } finally {
    await writeCopies(db, audiobookDir, file.id);
  }
}

async function movePlanned(
  db: Db,
  audiobookDir: string,
  file: { id: string; path: string },
  { tracks, place, moves }: Awaited<ReturnType<typeof planAudiobook>>,
) {
  const commit = (tx: Pick<Db, "update">) => {
    tx.update(bookFile)
      .set({ path: place.path })
      .where(eq(bookFile.id, file.id))
      .run();
    tracks.forEach((track, i) => {
      tx.update(audioTrack)
        .set({ path: place.tracks[i] })
        .where(eq(audioTrack.id, track.id))
        .run();
    });
  };
  const changed = moves.filter(({ from, to }) => from !== to);
  const [first] = changed;
  if (!first) {
    // A row from before single files had no folder may still name one.
    if (place.path !== file.path) db.transaction(commit);
    return "kept";
  }

  const [from, to] = [first.from, first.to].map((path) =>
    join(audiobookDir, path),
  ) as [string, string];
  // Files may take each other's names, or one that of its own folder.
  const areInTheWay =
    changed.length > 1 || (isOnDisk(to) && !isSameEntry(from, to));
  const aside = areInTheWay
    ? { path: audiobookAside(), from: file.path }
    : null;
  await moveWithNames(
    db,
    audiobookDir,
    [place.path, file.path],
    {
      fileId: file.id,
      aside,
      moves: aside
        ? moves.map((move) => ({
            from: aside.path + move.from.slice(file.path.length),
            to: move.to,
          }))
        : changed,
    },
    commit,
  );
  // A folder that a single file leaves can hold others that are empty.
  if (!aside) await removeEmptyFolders(audiobookDir, file.path);
  await removeEmptyParents(audiobookDir, aside ? file.path : first.from);
  return "moved";
}

/**
 * Deletes the audiobook's file, or its folder with everything in it, then the
 * rows; only the rows when what is there is not its own. An audiobook that is
 * not as expected, even if it changed while this waited its turn, stays.
 * Whether it was deleted.
 */
export function removeAudiobook(
  db: Db,
  audiobookDir: string,
  bookId: string,
  fileId: string,
  { createdAt, missing }: Expected = {},
) {
  return inTurn(audiobookTurn(bookId), async () => {
    const file = findFile(db, bookId, fileId);
    if (createdAt !== undefined && file.createdAt !== createdAt) return false;
    if (missing) assertFolderThere(db, audiobookDir, file);
    await undoPending(db, audiobookDir, file.id);
    const isThere = (track: { path: string }) =>
      existsSync(join(audiobookDir, track.path));
    if (missing && tracksOf(db, file.id).some(isThere)) return false;
    await removeCopies(db, audiobookDir, file.id);
    if (await ownsPlace(db, audiobookDir, file)) {
      await rm(join(audiobookDir, file.path), { recursive: true, force: true });
    } else {
      await removeEmptyFolders(audiobookDir, file.path);
    }
    await removeEmptyParents(audiobookDir, file.path);
    db.transaction((tx) => {
      removeTranscript(tx, file.id);
      tx.delete(bookFile).where(eq(bookFile.id, file.id)).run();
    });
    return true;
  });
}

/** Any of the tracks' files is gone. */
export function audiobookMissing(
  audiobookDir: string,
  tracks: { path: string }[],
) {
  return tracks.some((track) => !existsSync(join(audiobookDir, track.path)));
}
