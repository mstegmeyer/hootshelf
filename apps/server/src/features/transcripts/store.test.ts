import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Db, openDatabase } from "../../db/client.ts";
import { setMeta } from "../../db/meta.ts";
import { book, bookFile } from "../../db/schema.ts";
import {
  appendLines,
  indexTranscripts,
  lineRoom,
  removeTranscript,
  saveTranscript,
} from "./store.ts";

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "hootshelf-transcripts-"));
  db = openDatabase(dir);
  db.insert(book).values({ id: "b1", title: "T" }).run();
  db.insert(book).values({ id: "b2", title: "U" }).run();
  for (const [id, bookId] of [
    ["f1", "b1"],
    ["f2", "b2"],
  ] as const) {
    db.insert(bookFile)
      .values({
        id,
        bookId,
        format: "audio",
        path: `${id}.m4b`,
        size: 1,
        sha256: id,
        uploadSha256: id,
      })
      .run();
  }
});

afterEach(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true });
});

const lines = (...texts: string[]) =>
  texts.map((text, i) => ({ start: i * 1000, end: i * 1000 + 900, text }));

const save = (fileId: string, ...texts: string[]) =>
  db.transaction((tx) =>
    saveTranscript(tx, { fileId, createdAt: 1, lines: lines(...texts) }),
  );

const remove = (fileId: string) =>
  db.transaction((tx) => removeTranscript(tx, fileId));

const found = (match: string) =>
  db.$client
    .prepare(
      "select rowid from transcript_index where transcript_index match ? order by rowid",
    )
    .pluck()
    .all(match);

const counts = () =>
  ["transcript", "transcript_line", "transcript_index"].map((table) =>
    db.$client.prepare(`select count(*) from ${table}`).pluck().get(),
  );

const words = () =>
  db.$client
    .prepare("select word from transcript_word order by word")
    .pluck()
    .all();

describe("transcripts", () => {
  it("indexes each line with the next one", () => {
    save("f1", "lag tiefer", "Schnee, so weit");
    expect(found('text : "tiefer schnee"')).toEqual([lineRoom]);
    expect(words()).toEqual(["lag", "schnee", "so", "tiefer", "weit"]);
  });

  it("indexes the seam between two pieces", () => {
    save("f1", "lag tiefer");
    const id = 1;
    db.transaction((tx) =>
      appendLines(
        tx,
        id,
        [{ start: 1000, end: 1900, text: "Schnee, so weit" }],
        null,
      ),
    );
    expect(found('text : "tiefer schnee"')).toEqual([lineRoom]);
    expect(counts()).toEqual([1, 2, 2]);
  });

  it("replaces the old transcript", () => {
    save("f1", "lag tiefer", "Schnee, so weit");
    save("f1", "Regen");
    expect(counts()).toEqual([1, 1, 1]);
    expect(found('text : "tiefer"')).toEqual([]);
  });

  it("removes only its own lines", () => {
    save("f1", "lag tiefer", "Schnee, so weit");
    save("f2", "Regen", "und Wind", "am Meer");
    remove("f1");
    expect(counts()).toEqual([1, 3, 3]);
    expect(found('text : "meer"')).toHaveLength(2);
    remove("f1");
    expect(counts()).toEqual([1, 3, 3]);
  });

  it("rebuilds the index for a new version", () => {
    save("f1", "lag tiefer", "Schnee, so weit");
    save("f2", "Regen");
    save("f2", "am Meer");
    expect(words()).toContain("regen");
    db.$client.exec("delete from transcript_index");
    indexTranscripts(db);
    expect(found('text : "tiefer schnee"')).toEqual([]);
    indexTranscripts(db, "next");
    expect(found('text : "tiefer schnee"')).toEqual([lineRoom]);
    expect(found('text : "am meer"')).toHaveLength(1);
    expect(words()).toEqual([
      "am",
      "lag",
      "meer",
      "schnee",
      "so",
      "tiefer",
      "weit",
    ]);
    db.$client.exec("delete from transcript_index");
    indexTranscripts(db, "next");
    expect(found('text : "tiefer schnee"')).toEqual([]);
  });

  it("rebuilds an outdated index when the database is opened", () => {
    save("f1", "lag tiefer");
    setMeta(db, "transcript_index", "old");
    db.$client.exec("delete from transcript_index");
    db.$client.close();
    db = openDatabase(dir);
    expect(found('text : "tiefer"')).toEqual([lineRoom]);
  });

  it("keeps an audiobook from being deleted without its transcript", () => {
    save("f1", "lag tiefer");
    expect(() =>
      db.delete(bookFile).where(eq(bookFile.id, "f1")).run(),
    ).toThrow("FOREIGN KEY constraint failed");
  });
});
