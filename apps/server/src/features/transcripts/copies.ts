import { createHash } from "node:crypto";
import { existsSync, lstatSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { writeTranscript } from "@hootshelf/core";
import { and, asc, between, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Db, DbOrTx } from "../../db/client.ts";
import { audioTrack, transcript, transcriptLine } from "../../db/schema.ts";
import { withoutAudioEnding } from "../audiobooks/read.ts";
import { hashFile, isOnDisk } from "../files/common.ts";
import { movingPath } from "../files/move.ts";
import { pendingEntries } from "../files/replacements.ts";
import { isGone } from "../files/undo.ts";
import { linesOf } from "./store.ts";

// The VTT files beside an audiobook's tracks are copies of what the database
// holds. Call these functions in the audiobook's turn. They never fail.

export const copyPath = (track: string) => `${withoutAudioEnding(track)}.vtt`;

const sha256Of = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** Whether a plain file with these bytes is at `path`. */
const isFileWith = async (path: string, sha256: string) =>
  lstatSync(path).isFile() && (await hashFile(path)).sha256 === sha256;

const setHash = (
  db: DbOrTx,
  trackId: string,
  transcriptSha256: string | null,
) =>
  db
    .update(audioTrack)
    .set({ transcriptSha256 })
    .where(eq(audioTrack.id, trackId))
    .run();

/** A stopped change that is not undone yet: its files are not where the rows say. */
const isUnsettled = (db: Db, audiobookDir: string, fileId: string) =>
  pendingEntries(db).some(
    ({ entry }) => entry?.fileId === fileId && !isGone(audiobookDir, entry),
  );

/** Writes the copies that are not there, beside the tracks that are. */
export async function writeCopies(
  db: Db,
  audiobookDir: string,
  fileId: string,
) {
  let failure: unknown;
  try {
    const found = db
      .select({ id: transcript.id, until: transcript.until })
      .from(transcript)
      .where(eq(transcript.fileId, fileId))
      .get();
    // Half a transcript beside the audio would pass for the whole one at a
    // later import.
    if (!found || found.until !== null) return;
    if (isUnsettled(db, audiobookDir, fileId)) return;
    const tracks = db
      .select()
      .from(audioTrack)
      .where(eq(audioTrack.fileId, fileId))
      .orderBy(asc(audioTrack.position))
      .all();
    const isWanted = ({ path, transcriptSha256 }: (typeof tracks)[number]) =>
      (transcriptSha256 === null ||
        !existsSync(join(audiobookDir, copyPath(path)))) &&
      // No folder and no file where a disk is not mounted.
      existsSync(join(audiobookDir, path));
    if (!tracks.some(isWanted)) return;
    const lines = db
      .select()
      .from(transcriptLine)
      .where(between(transcriptLine.id, ...linesOf(found.id)))
      .orderBy(asc(transcriptLine.id))
      .all();
    const texts = writeTranscript(lines, tracks);
    const copies: {
      id: string;
      path: string;
      text: string;
      isThere: boolean;
    }[] = [];
    for (const [i, track] of tracks.entries()) {
      if (!isWanted(track)) continue;
      const text = texts[i] as string;
      const path = join(audiobookDir, copyPath(track.path));
      try {
        const isThere = isOnDisk(path);
        if (isThere && !(await isFileWith(path, sha256Of(text)))) continue;
        copies.push({ id: track.id, path, text, isThere });
      } catch (error) {
        failure ??= error;
      }
    }
    // Recorded before the first file: a stop must not leave one that no row
    // knows, while a row without its file is written again. In one commit, as
    // each waits for the disk.
    db.transaction((tx) => {
      for (const { id, text } of copies) setHash(tx, id, sha256Of(text));
    });
    const unwritten: string[] = [];
    for (const { id, path, text, isThere } of copies) {
      if (isThere) continue;
      try {
        if (!(await writeWhole(path, text))) unwritten.push(id);
      } catch (error) {
        unwritten.push(id);
        failure ??= error;
      }
    }
    if (unwritten.length > 0) {
      db.update(audioTrack)
        .set({ transcriptSha256: null })
        .where(inArray(audioTrack.id, unwritten))
        .run();
    }
  } catch (error) {
    failure = error;
  }
  if (failure) {
    console.warn(
      `Transcript files of audiobook ${fileId} not written: ${failure}`,
    );
  }
}

/**
 * Under another name first, which the next start deletes after a stop. Whether
 * it got its name: somebody else's file that came in meanwhile stays.
 */
async function writeWhole(path: string, text: string) {
  const temporary = movingPath(dirname(path));
  try {
    await writeFile(temporary, text);
    if (isOnDisk(path)) return false;
    await rename(temporary, path);
    return true;
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

/** Deletes the copies that are still as written, and forgets all of them. */
export async function removeCopies(
  db: Db,
  audiobookDir: string,
  fileId: string,
) {
  let failure: unknown;
  try {
    const tracks = db
      .select()
      .from(audioTrack)
      .where(
        and(
          eq(audioTrack.fileId, fileId),
          isNotNull(audioTrack.transcriptSha256),
        ),
      )
      .all();
    for (const { path, transcriptSha256 } of tracks) {
      const copy = join(audiobookDir, copyPath(path));
      try {
        if (
          isOnDisk(copy) &&
          (await isFileWith(copy, transcriptSha256 as string))
        ) {
          await rm(copy);
        }
      } catch (error) {
        failure ??= error;
      }
    }
    // All at once, as each commit waits for the disk. A stop before it leaves
    // rows without their files, which are written again.
    if (tracks.length > 0) {
      db.update(audioTrack)
        .set({ transcriptSha256: null })
        .where(eq(audioTrack.fileId, fileId))
        .run();
    }
  } catch (error) {
    failure = error;
  }
  if (failure) {
    console.warn(
      `Transcript files of audiobook ${fileId} not removed: ${failure}`,
    );
  }
}

export const hasCopies = (db: Pick<Db, "select">, fileId: string) =>
  !db
    .select({ id: audioTrack.id })
    .from(audioTrack)
    .where(
      and(eq(audioTrack.fileId, fileId), isNull(audioTrack.transcriptSha256)),
    )
    .get();
