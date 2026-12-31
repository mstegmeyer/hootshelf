import { basename } from "node:path";
import { setImmediate } from "node:timers/promises";
import {
  chapterAt,
  lineQuery,
  readTranscript,
  type TranscriptFile,
  type TranscriptLine,
  type TranscriptRefusal,
  trackOfUnknownLength,
  writeWebVtt,
} from "@hootshelf/core";
import * as queries from "@hootshelf/queries";
import { and, asc, between, eq, inArray } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import { countRows, type Db } from "../../db/client.ts";
import {
  audioChapter,
  book,
  bookFile,
  transcript,
  transcriptLine,
} from "../../db/schema.ts";
import type { Deps } from "../../deps.ts";
import { audiobookTurn, tracksOf } from "../audiobooks/store.ts";
import { coverUrls } from "../books/covers.ts";
import { librarySource } from "../books/library.ts";
import { findFileById } from "../files/service.ts";
import { inTurn } from "../files/turns.ts";
import { hasCopies, removeCopies, writeCopies } from "./copies.ts";
import { findLines } from "./line-search-thread.ts";
import {
  appendLines,
  freeLines,
  lineRoom,
  linesOf,
  removeTranscript,
  saveTranscript,
} from "./store.ts";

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
          hasCopies: hasCopies(db, fileId),
          until: found.until,
          inBrowser: found.model !== null,
          model: found.model,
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

/** In the audiobook's turn, as its transcript files are written and deleted. */
async function inAudiobookTurn<T>(
  db: Db,
  fileId: string,
  work: () => Promise<T>,
) {
  return inTurn(audiobookTurn(findAudiobook(db, fileId).bookId), work);
}

// A replaced audiobook keeps its id.
function assertSameAudio(db: Db, fileId: string, createdAt: number) {
  if (findAudiobook(db, fileId).createdAt !== createdAt) {
    throw new ApiError(
      409,
      "audiobook_replaced",
      "The audiobook was replaced in the meantime",
    );
  }
}

const invalidTranscript = (message: string) =>
  new ApiError(400, "invalid_transcript", message);

/** Stores the files as the audiobook's transcript, if it is still the audio of `createdAt`. */
export function uploadTranscript(
  db: Db,
  audiobookDir: string,
  clock: Clock,
  fileId: string,
  { createdAt, files }: { createdAt: number; files: TranscriptFile[] },
) {
  return inAudiobookTurn(db, fileId, async () => {
    // Checked before the files, which may only fail to fit because the tracks
    // are others now.
    assertSameAudio(db, fileId, createdAt);
    const read = readTranscript(files, transcriptTracks(db, fileId));
    if ("refused" in read) {
      throw invalidTranscript(refusalMessage(read.refused));
    }
    await removeCopies(db, audiobookDir, fileId);
    try {
      db.transaction((tx) =>
        saveTranscript(tx, {
          fileId,
          createdAt: clock.now(),
          lines: read.lines,
        }),
      );
    } finally {
      await writeCopies(db, audiobookDir, fileId);
    }
    return transcriptState(db, fileId);
  });
}

type Piece = {
  createdAt: number;
  model: string;
  /** The `createdAt` of the transcript that the first piece takes the place of. */
  replaces?: number;
  from: number;
  to: number;
  lines: TranscriptLine[];
};

/** The book's length, if the piece and its lines lie within it. */
function assertPieceFits(db: Db, fileId: string, { from, to, lines }: Piece) {
  const tracks = transcriptTracks(db, fileId);
  const unknown = trackOfUnknownLength(tracks);
  if (unknown !== null) {
    throw invalidTranscript(
      refusalMessage({ reason: "unknownLength", track: unknown }),
    );
  }
  const total = tracks.reduce((sum, track) => sum + track.duration, 0);
  if (from >= to || to > total) {
    throw invalidTranscript(
      `A piece from ${from} to ${to} ms does not fit into ${total} ms`,
    );
  }
  const outside = lines.find(
    ({ start, end }) => start < from || end > to || end < start,
  );
  if (outside) {
    throw invalidTranscript(
      `A line from ${outside.start} to ${outside.end} ms does not fit into the piece`,
    );
  }
  return total;
}

/** Adds a piece of a transcript made in the browser, where the saved lines end. */
export function appendTranscript(
  db: Db,
  audiobookDir: string,
  clock: Clock,
  fileId: string,
  piece: Piece,
) {
  return inAudiobookTurn(db, fileId, async () => {
    const { createdAt, model, replaces, from, to, lines } = piece;
    assertSameAudio(db, fileId, createdAt);
    const total = assertPieceFits(db, fileId, piece);
    const until = to === total ? null : to;
    const old = findTranscript(db, fileId);
    const found = from === 0 && old?.createdAt === replaces ? undefined : old;
    if (found ? from !== found.until || model !== found.model : from !== 0) {
      throw new ApiError(
        409,
        "transcript_moved_on",
        "The transcript does not end where this piece starts, or is another model's",
      );
    }
    if (old && !found) await removeCopies(db, audiobookDir, fileId);
    try {
      db.transaction((tx) => {
        const id =
          found?.id ??
          saveTranscript(tx, {
            fileId,
            createdAt: clock.now(),
            lines: [],
            model,
          });
        if (lines.length > freeLines(tx, id)) {
          throw invalidTranscript("The transcript has too many lines");
        }
        appendLines(tx, id, lines, until);
      });
    } finally {
      await writeCopies(db, audiobookDir, fileId);
    }
    return transcriptState(db, fileId);
  });
}

/** A transcript's lines in the order of time, and where an unfinished one ends. */
export function transcriptLines(db: Db, fileId: string) {
  const { sha256 } = findAudiobook(db, fileId);
  const found = findTranscript(db, fileId);
  if (!found) {
    throw new ApiError(404, "not_found", "The audiobook has no transcript");
  }
  const lines = db
    .select({
      start: transcriptLine.start,
      end: transcriptLine.end,
      text: transcriptLine.text,
    })
    .from(transcriptLine)
    .where(between(transcriptLine.id, ...linesOf(found.id)))
    .orderBy(asc(transcriptLine.id))
    .all();
  const { createdAt, until, model } = found;
  return { sha256, createdAt, until, inBrowser: model !== null, lines };
}

/** The whole book's transcript as one WebVTT file, and the book's title. */
export function transcriptDownload(db: Db, fileId: string) {
  const { bookId } = findAudiobook(db, fileId);
  const { lines } = transcriptLines(db, fileId);
  const title = db
    .select({ title: book.title })
    .from(book)
    .where(eq(book.id, bookId))
    .get()?.title;
  return { title, text: writeWebVtt(lines) };
}

/** With `createdAt` only the transcript made then: another one stays. */
export function deleteTranscript(
  db: Db,
  audiobookDir: string,
  fileId: string,
  createdAt?: number,
) {
  return inAudiobookTurn(db, fileId, async () => {
    findAudiobook(db, fileId);
    const found = findTranscript(db, fileId);
    if (createdAt !== undefined && found && found.createdAt !== createdAt) {
      return;
    }
    await removeCopies(db, audiobookDir, fileId);
    db.transaction((tx) => removeTranscript(tx, fileId));
  });
}

const copyRuns = new WeakMap<Db, { isStopped: boolean; done: Promise<void> }>();

/** Writes the missing transcript files in the background, one audiobook after the other. */
export function startCopies({ db, paths }: Pick<Deps, "db" | "paths">) {
  const run = { isStopped: false, done: Promise.resolve() };
  const writeAll = async () => {
    // The caller goes on before any audiobook is looked at.
    await setImmediate();
    const files = db
      .select({ fileId: transcript.fileId, bookId: bookFile.bookId })
      .from(transcript)
      .innerJoin(bookFile, eq(bookFile.id, transcript.fileId))
      .orderBy(asc(transcript.id))
      .all();
    for (const { fileId, bookId } of files) {
      await setImmediate();
      if (run.isStopped) return;
      await inTurn(audiobookTurn(bookId), () =>
        writeCopies(db, paths.audiobookDir, fileId),
      );
    }
  };
  run.done = writeAll().catch((error) =>
    console.warn(`Transcript files not checked: ${error}`),
  );
  copyRuns.set(db, run);
}

/** Ends the run after the audiobook it is at. */
export function stopCopies(db: Db): Promise<void> {
  const run = copyRuns.get(db);
  if (!run) return Promise.resolve();
  run.isStopped = true;
  return run.done;
}

/** The transcripts of the books that `filters` leave, by their ids. */
function searchedTranscripts(
  db: Db,
  userId: string,
  filters: queries.LibraryFilters,
  fileId: string | undefined,
) {
  const rows = db
    .select({
      id: transcript.id,
      fileId: transcript.fileId,
      sha256: bookFile.sha256,
      bookId: book.id,
      title: book.title,
      foldedTitle: book.foldedTitle,
      authors: book.authors,
      coverPath: book.coverPath,
      coverTone: book.coverTone,
    })
    .from(transcript)
    .innerJoin(bookFile, eq(bookFile.id, transcript.fileId))
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .where(
      and(
        queries.libraryWhere(db, librarySource, userId, filters),
        fileId ? eq(transcript.fileId, fileId) : undefined,
      ),
    )
    .all();
  return new Map(rows.map((row) => [row.id, row]));
}

function chaptersOf(db: Db, fileIds: string[]) {
  const rows = db
    .select()
    .from(audioChapter)
    .where(inArray(audioChapter.fileId, fileIds))
    .orderBy(asc(audioChapter.position))
    .all();
  return Map.groupBy(rows, (row) => row.fileId);
}

/** The lines that come closest to `q`, the best first. */
export async function searchTranscripts(
  db: Db,
  userId: string,
  {
    q,
    fileId,
    limit,
    ...filters
  }: queries.LibraryFilters & { q: string; fileId?: string; limit: number },
) {
  const words = lineQuery(q);
  if (!words) return [];
  const searched = searchedTranscripts(db, userId, filters, fileId);
  if (searched.size === 0) return [];
  const lines = await findLines(db.$client.name, {
    words,
    transcripts:
      searched.size === countRows(db, transcript) ? null : [...searched.keys()],
    limit,
  });

  const hits = lines
    // A transcript uploaded during the search has no book here.
    .flatMap((line) => {
      const of = searched.get(Math.floor(line.id / lineRoom));
      return of ? [{ ...line, of }] : [];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        compareText(a.of.foldedTitle, b.of.foldedTitle) ||
        a.start - b.start,
    )
    .slice(0, limit);
  const chapters = chaptersOf(
    db,
    hits.map((hit) => hit.of.fileId),
  );
  return hits.map(({ start, text, of }) => {
    const own = chapters.get(of.fileId);
    // Only the chapter's end, which is not used, needs the book's duration.
    const chapter = own && chapterAt({ duration: 0, chapters: own }, start);
    return {
      bookId: of.bookId,
      fileId: of.fileId,
      title: of.title,
      authors: of.authors,
      coverUrl: coverUrls(of.bookId, of.coverPath, of.coverTone).coverUrl,
      sha256: of.sha256,
      start,
      text,
      chapter: chapter ? { index: chapter.index, title: chapter.title } : null,
    };
  });
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
