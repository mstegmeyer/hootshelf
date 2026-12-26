import { searchWords, type TranscriptLine } from "@hootshelf/core";
import { asc, between, eq, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "../../db/client.ts";
import { getMeta, setMeta } from "../../db/meta.ts";
import { transcript, transcriptLine, transcriptWord } from "../../db/schema.ts";
import { foldVersion } from "../books/fold.ts";
import { fileToken } from "./line-search.ts";

/** Of one transcript's files together: about 100 hours of audio. */
export const maxTranscriptBytes = 10 * 1024 * 1024;

/** Room for the lines of one transcript: line id = transcript id * this + position. */
export const lineRoom = 2 ** 20;

/** The second part is for changes to the index itself. */
const indexVersion = `${foldVersion}.1`;
const indexVersionKey = "transcript_index";

/** The first and the last id a transcript's lines can have. */
export const linesOf = (transcriptId: number) =>
  [transcriptId * lineRoom, (transcriptId + 1) * lineRoom - 1] as const;

// Each row also holds the next line's words, so that a phrase that runs on
// into that line is found.
function indexLines(
  tx: DbOrTx,
  transcriptId: number,
  lines: { text: string }[],
) {
  const words = lines.map(({ text }) => searchWords(text));
  const rows = words.map((own, position) => [
    transcriptId * lineRoom + position,
    [...own, ...(words[position + 1] ?? [])].join(" "),
  ]);
  tx.run(sql`insert into transcript_index (rowid, file, text)
    select value ->> 0, ${fileToken(transcriptId)}, value ->> 1 from json_each(${JSON.stringify(rows)})`);
  tx.run(
    sql`insert or ignore into transcript_word (word) select value from json_each(${JSON.stringify([...new Set(words.flat())])})`,
  );
}

/** Stores the transcript in place of the file's old one. */
export function saveTranscript(
  tx: DbOrTx,
  {
    fileId,
    createdAt,
    lines,
  }: { fileId: string; createdAt: number; lines: TranscriptLine[] },
) {
  removeTranscript(tx, fileId);
  const { id } = tx
    .insert(transcript)
    .values({ fileId, createdAt })
    .returning({ id: transcript.id })
    .get();
  const rows = lines.map(({ start, end, text }, position) => [
    id * lineRoom + position,
    start,
    end,
    text,
  ]);
  tx.run(sql`insert into transcript_line (id, start, "end", text)
    select value ->> 0, value ->> 1, value ->> 2, value ->> 3 from json_each(${JSON.stringify(rows)})`);
  indexLines(tx, id, lines);
}

/** Deletes the file's transcript with its lines, if it has one. */
export function removeTranscript(tx: DbOrTx, fileId: string) {
  const found = tx
    .select({ id: transcript.id })
    .from(transcript)
    .where(eq(transcript.fileId, fileId))
    .get();
  if (!found) return;
  const [first, last] = linesOf(found.id);
  tx.run(
    // As BigInt, which is bound as an integer: FTS5 ignores the REAL that a
    // number becomes and scans the whole index.
    sql`delete from transcript_index where rowid between ${BigInt(first)} and ${BigInt(last)}`,
  );
  tx.delete(transcriptLine)
    .where(between(transcriptLine.id, first, last))
    .run();
  tx.delete(transcript).where(eq(transcript.id, found.id)).run();
}

/**
 * Builds the index and its words anew from the lines whenever the stored
 * `transcript_index` differs from `version`, then records `version`.
 */
export function indexTranscripts(db: Db, version = indexVersion) {
  if (getMeta(db, indexVersionKey) === version) return;
  db.transaction((tx) => {
    tx.run(sql`delete from transcript_index`);
    tx.delete(transcriptWord).run();
    const transcripts = tx.select({ id: transcript.id }).from(transcript).all();
    if (transcripts.length > 0) {
      console.log(
        `Building the search index of ${transcripts.length} transcripts, which can take minutes`,
      );
    }
    for (const { id } of transcripts) {
      const lines = tx
        .select({ text: transcriptLine.text })
        .from(transcriptLine)
        .where(between(transcriptLine.id, ...linesOf(id)))
        .orderBy(asc(transcriptLine.id))
        .all();
      indexLines(tx, id, lines);
    }
    setMeta(tx, indexVersionKey, version);
  });
}
