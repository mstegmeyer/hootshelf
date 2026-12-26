import { basename } from "node:path";
import {
  readTranscript,
  type TranscriptFile,
  type TranscriptRefusal,
  writeWebVtt,
} from "@hootshelf/core";
import { asc, between, eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import { countRows, type Db } from "../../db/client.ts";
import { book, transcript, transcriptLine } from "../../db/schema.ts";
import { tracksOf } from "../audiobooks/store.ts";
import { findFileById } from "../files/service.ts";
import { linesOf, removeTranscript, saveTranscript } from "./store.ts";

function findAudiobook(db: Pick<Db, "select">, fileId: string) {
  const file = findFileById(db, fileId);
  if (file.format !== "audio") {
    throw new ApiError(400, "not_audiobook", "The file is not an audiobook");
  }
  return file;
}

const transcriptTracks = (db: Db, fileId: string) =>
  tracksOf(db, fileId).map(({ path, duration }) => ({
    name: basename(path),
    duration,
  }));

const findTranscript = (db: Db, fileId: string) =>
  db.select().from(transcript).where(eq(transcript.fileId, fileId)).get();

export function transcriptState(db: Db, fileId: string) {
  const { createdAt } = findAudiobook(db, fileId);
  const found = findTranscript(db, fileId);
  return {
    createdAt,
    tracks: transcriptTracks(db, fileId),
    transcript: found
      ? {
          createdAt: found.createdAt,
          lines: countRows(
            db,
            transcriptLine,
            between(transcriptLine.id, ...linesOf(found.id)),
          ),
        }
      : null,
  };
}

function refusalMessage(refused: TranscriptRefusal) {
  switch (refused.reason) {
    case "unknownLength":
      return `The length of the track ${refused.track} is unknown`;
    case "wrongNumber":
      return `Send one file, or one for each of the ${refused.tracks} tracks, not ${refused.files}`;
    case "notWebVtt":
      return `${refused.file} is not a WebVTT file`;
    case "noLines":
      return `${refused.file} has no lines`;
    case "afterEnd":
      return `${refused.file} has a line at ${refused.start} ms, but its audio ends at ${refused.end} ms`;
  }
}

/** Stores the files as the audiobook's transcript, if it is still the audio of `createdAt`. */
export function uploadTranscript(
  db: Db,
  clock: Clock,
  fileId: string,
  { createdAt, files }: { createdAt: number; files: TranscriptFile[] },
) {
  findAudiobook(db, fileId);
  const read = readTranscript(files, transcriptTracks(db, fileId));
  db.transaction((tx) => {
    // A replaced audiobook keeps its id. Checked before the files, which may
    // only fail to fit because the tracks are others now.
    if (findAudiobook(tx, fileId).createdAt !== createdAt) {
      throw new ApiError(
        409,
        "audiobook_replaced",
        "The audiobook was replaced in the meantime",
      );
    }
    if ("refused" in read) {
      throw new ApiError(
        400,
        "invalid_transcript",
        refusalMessage(read.refused),
      );
    }
    saveTranscript(tx, { fileId, createdAt: clock.now(), lines: read.lines });
  });
  return transcriptState(db, fileId);
}

/** The whole book's transcript as one WebVTT file, and the book's title. */
export function transcriptDownload(db: Db, fileId: string) {
  const { bookId } = findAudiobook(db, fileId);
  const found = findTranscript(db, fileId);
  if (!found) {
    throw new ApiError(404, "not_found", "The audiobook has no transcript");
  }
  const lines = db
    .select()
    .from(transcriptLine)
    .where(between(transcriptLine.id, ...linesOf(found.id)))
    .orderBy(asc(transcriptLine.id))
    .all();
  const title = db
    .select({ title: book.title })
    .from(book)
    .where(eq(book.id, bookId))
    .get()?.title;
  return { title, text: writeWebVtt(lines) };
}

export function deleteTranscript(db: Db, fileId: string) {
  findAudiobook(db, fileId);
  db.transaction((tx) => removeTranscript(tx, fileId));
}
