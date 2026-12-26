import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { defaultPatterns } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import { setMeta } from "../../db/meta.ts";
import { bookFile } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import {
  getFilePatterns,
  storeFilePatterns,
} from "../file-patterns/service.ts";
import { removeEmptyParents } from "./common.ts";
import { bookNames, freeEbookPath } from "./names.ts";

async function setup() {
  const app = createTestApp();
  await app.setupAdmin();
  /** Creates the files and their folders in the e-book folder. */
  const put = (...paths: string[]) => {
    for (const path of paths) {
      mkdirSync(dirname(join(app.ebookDir, path)), { recursive: true });
      writeFileSync(join(app.ebookDir, path), "bytes");
    }
  };
  return { ...app, put };
}

describe("the stored patterns", () => {
  it("are the default until an admin stores others", async () => {
    const { db } = await setup();
    expect(getFilePatterns(db)).toEqual(defaultPatterns);
    const flat = { ...defaultPatterns, ebook: "{title}" };
    storeFilePatterns(db, flat);
    expect(getFilePatterns(db)).toEqual(flat);
  });

  it.each([
    "not JSON",
    "null",
    JSON.stringify({ ebook: "{title}" }),
    JSON.stringify({ ...defaultPatterns, ebook: 1 }),
    JSON.stringify({ ...defaultPatterns, ebook: "{author}" }),
  ])("are the default when %s is stored", async (stored) => {
    const { db } = await setup();
    setMeta(db, "files.patterns", stored);
    expect(getFilePatterns(db)).toEqual(defaultPatterns);
  });
});

describe("a free place for an e-book", () => {
  it("takes the first author and the series from the book", async () => {
    const { db } = await setup();
    const id = bareBook(db, {
      title: "Good Omens",
      authors: ["Terry Pratchett", "Neil Gaiman"],
      seriesName: "Omens",
      seriesPosition: 1,
      publishedYear: 1990,
      language: "en",
    });
    expect(bookNames(db, id)).toEqual({
      author: "Terry Pratchett",
      authorSort: "Pratchett, Terry",
      title: "Good Omens",
      series: "Omens",
      number: 1,
      year: 1990,
      language: "en",
    });
  });

  it("numbers only the last part, ignoring case, and keeps its own", async () => {
    const { db, ebookDir, put } = await setup();
    const id = bareBook(db, { title: "Dune", authors: ["Frank Herbert"] });
    const free = (current?: { id: string; path: string }) =>
      freeEbookPath(
        db,
        ebookDir,
        bookNames(db, id),
        defaultPatterns.ebook,
        "epub",
        current,
      );
    put("Herbert, Frank/Dune.epub");
    db.insert(bookFile)
      .values({
        bookId: id,
        format: "epub",
        path: "herbert, frank/dune (2).epub",
        size: 1,
        sha256: "a",
        uploadSha256: "a",
      })
      .run();

    expect(free()).toBe("Herbert, Frank/Dune (3).epub");
    expect(free({ id: "own", path: "Herbert, Frank/DUNE.epub" })).toBe(
      "Herbert, Frank/Dune.epub",
    );
  });
});

describe("removing empty folders", () => {
  it("climbs up to the first folder that holds something else", async () => {
    const { ebookDir, put } = await setup();
    put("a/keep.txt", "a/b/c/.DS_Store", "a/b/c/@eaDir/x/thumb.jpg");

    await removeEmptyParents(ebookDir, "a/b/c/gone.epub");

    expect(readdirSync(join(ebookDir, "a"))).toEqual(["keep.txt"]);
  });

  it("keeps a folder with another folder in it, and its system files", async () => {
    const { ebookDir, put } = await setup();
    put("a/.DS_Store", "a/other/book.epub");

    await removeEmptyParents(ebookDir, "a/gone.epub");

    expect(readdirSync(join(ebookDir, "a")).sort()).toEqual([
      ".DS_Store",
      "other",
    ]);
  });

  it("goes on above a folder that is gone and stops at the root", async () => {
    const { ebookDir } = await setup();
    mkdirSync(join(ebookDir, "a"), { recursive: true });

    await removeEmptyParents(`${ebookDir}/`, "a/b/gone.epub");

    expect(existsSync(join(ebookDir, "a"))).toBe(false);
    expect(existsSync(ebookDir)).toBe(true);
  });
});
