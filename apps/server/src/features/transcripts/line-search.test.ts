import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lineQuery } from "@hootshelf/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, openDatabase } from "../../db/client.ts";
import { book, bookFile } from "../../db/schema.ts";
import { createLineSearch, type FoundLine } from "./line-search.ts";
import { lineRoom, saveTranscript } from "./store.ts";

let dir: string;
let db: Db;
let search: ReturnType<typeof createLineSearch>;

function save(fileId: string, texts: string[]) {
  db.insert(book).values({ id: fileId, title: fileId }).run();
  db.insert(bookFile)
    .values({
      id: fileId,
      bookId: fileId,
      format: "audio",
      path: `${fileId}.m4b`,
      size: 1,
      sha256: fileId,
      uploadSha256: fileId,
    })
    .run();
  const lines = texts.map((text, i) => ({
    start: i * 1000,
    end: i * 1000 + 900,
    text,
  }));
  db.transaction((tx) => saveTranscript(tx, { fileId, createdAt: 1, lines }));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "hootshelf-line-search-"));
  db = openDatabase(dir);
  save("f1", [
    "Er ging hinaus.",
    "Und dann lag über den Wäldern tiefer",
    "Schnee, so weit man sah.",
    "Im tiefen Schnee schlief der Fuchs.",
    "Niemand kam.",
    `Don't panic, sagte er "laut" - und (NOT) lief; AND OR NEAR`,
  ]);
  save("f2", ["Tiefer Schnee.", "Strauß und Müller", "schnee tiefer"]);
  search = createLineSearch(db.$client);
});

afterEach(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true });
});

const find = (
  typed: string,
  {
    transcripts = null,
    limit = 20,
  }: { transcripts?: number[] | null; limit?: number } = {},
) => search({ words: lineQuery(typed) ?? [], transcripts, limit });

/** `[transcript, position, rank]`, in reading order within each rank. */
const places = (found: FoundLine[]) =>
  [...found]
    .sort((a, b) => a.rank - b.rank || a.id - b.id)
    .map(({ id, rank }) => [Math.floor(id / lineRoom), id % lineRoom, rank]);

describe("line search", () => {
  it.each([
    [
      "tiefer schnee",
      [
        [1, 1, 0],
        [2, 0, 0],
        [2, 2, 1],
        [1, 3, 2],
      ],
    ],
    [
      "TIEFER SCHN",
      [
        [1, 1, 0],
        [2, 0, 0],
        [2, 2, 1],
        [1, 3, 2],
      ],
    ],
    ["strauss mull", [[2, 1, 1]]],
    ["wäldern s", [[1, 1, 1]]],
    ["don't", [[1, 5, 0]]],
    ["laut und not lief and or near", [[1, 5, 0]]],
  ])("finds %j", (typed, expected) => {
    expect(places(find(typed))).toEqual(expected);
  });

  it("looks for similar words only while the list has room", () => {
    const found = find("tiefer schnee", { limit: 3 });
    expect(found.map((line) => line.rank)).not.toContain(2);
    expect(found).toHaveLength(3);
  });

  it("searches only the transcripts it is given", () => {
    expect(places(find("tiefer schnee", { transcripts: [2] }))).toEqual([
      [2, 0, 0],
      [2, 2, 1],
    ]);
  });

  it("shows both lines when the hit runs on", () => {
    const [first, second] = find("tiefer schnee");
    expect(first).toEqual({
      id: lineRoom + 1,
      rank: 0,
      start: 1000,
      text: "Und dann lag über den Wäldern tiefer Schnee, so weit man sah.",
    });
    expect(second?.text).toBe("Tiefer Schnee.");
  });

  it("knows the words of a transcript added since", () => {
    expect(find("leuchturm")).toEqual([]);
    save("f3", ["Der Leuchtturm."]);
    expect(places(find("leuchturm"))).toEqual([[3, 0, 2]]);
  });

  it("looks for similar words only in up to 20 words", () => {
    const words = Array.from({ length: 21 }, (_, i) => `wort${i + 10}`);
    save("f3", [words.join(" ")]);
    const typed = (count: number) =>
      ["wrot10", ...words.slice(1, count)].join(" ");
    expect(places(find(typed(20)))).toEqual([[3, 0, 2]]);
    expect(find(typed(21))).toEqual([]);
  });

  it.each([
    ["niemand kam", 2],
    ["fuchs", 1],
  ])("asks the index no round twice for %j", (typed, rounds) => {
    const asked: unknown[] = [];
    const prepare = db.$client.prepare.bind(db.$client);
    vi.spyOn(db.$client, "prepare").mockImplementation((source: string) => {
      const statement = prepare(source);
      if (source.includes(" match ")) {
        const iterate = statement.iterate.bind(statement);
        statement.iterate = (...values: unknown[]) => {
          asked.push(values[0]);
          return iterate(...values);
        };
      }
      return statement;
    });
    search = createLineSearch(db.$client);
    expect(find(typed)).toHaveLength(1);
    expect(asked).toHaveLength(rounds);
  });

  it("stops at 100", () => {
    save("f3", Array<string>(150).fill("Regen"));
    expect(find("regen", { limit: 3 })).toHaveLength(100);
  });
});
