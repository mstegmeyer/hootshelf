import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copyFixture, copyWithAlbum } from "../../test/audio.ts";
import { audioGroupsAfter, findAudioGroup } from "./groups.ts";

let importDir: string;
beforeEach(() => {
  importDir = mkdtempSync(join(tmpdir(), "groups-"));
});
afterEach(() => rmSync(importDir, { recursive: true, force: true }));

const put = (path: string, album: string) =>
  copyWithAlbum(
    path.endsWith(".m4b") ? "book.m4b" : "01 one.mp3",
    join(importDir, path),
    album,
  );

async function groups(after = "") {
  const found = [];
  for await (const { kind, key, files } of audioGroupsAfter(importDir, after)) {
    found.push([kind, key, files.length]);
  }
  return found;
}

describe("the audiobooks of the import folder", () => {
  it("are none without a folder", async () => {
    rmSync(importDir, { recursive: true });
    expect(await groups()).toEqual([]);
  });

  it("are single files at the top", async () => {
    put("Book.m4b", "Book");
    put("Other.mp3", "Other");
    expect(await groups()).toEqual([
      ["file", "Book.m4b", 1],
      ["file", "Other.mp3", 1],
    ]);
  });

  it("are folders at any depth", async () => {
    put("Ann/Emma/01.mp3", "Emma");
    put("Ann/Emma/02.mp3", "emma");
    put("Bob/Saga/One/01.mp3", "One");
    expect(await groups()).toEqual([
      ["folder", "Ann/Emma/", 2],
      ["folder", "Bob/Saga/One/", 1],
    ]);
  });

  it("take the discs of a set together", async () => {
    put("Dune/CD 1/01.mp3", "Dune (Disc 1)");
    put("Dune/CD 2/01.mp3", "Dune (Disc 2)");
    expect(await groups()).toEqual([["folder", "Dune/", 2]]);
  });

  it("keep numbered parts of different books apart", async () => {
    put("Saga/Part 1/01.mp3", "The Fall");
    put("Saga/Part 2/01.mp3", "The Rise");
    expect(await groups()).toEqual([
      ["folder", "Saga/Part 1/", 1],
      ["folder", "Saga/Part 2/", 1],
    ]);
  });

  it("are the M4Bs of a folder that holds several books", async () => {
    put("Books/a.m4b", "Emma");
    put("Books/b.m4b", "Dune");
    expect(await groups()).toEqual([
      ["file", "Books/a.m4b", 1],
      ["file", "Books/b.m4b", 1],
    ]);
  });

  it("leave other files of several books for the user to sort", async () => {
    put("Mix/a.mp3", "Emma");
    put("Mix/b.mp3", "Dune");
    expect(await groups()).toEqual([["mixed", "Mix/", 2]]);
  });

  it("stay apart beside a stray file", async () => {
    put("Ann/stray.mp3", "Stray");
    put("Ann/Emma/01.mp3", "Emma");
    put("Ann/Dune/01.mp3", "Dune");
    expect(await groups()).toEqual([
      ["mixed", "Ann/", 1],
      ["folder", "Ann/Dune/", 1],
      ["folder", "Ann/Emma/", 1],
    ]);
  });

  it("leave out hidden entries and folders without audio", async () => {
    copyFixture("book.m4b", join(importDir, ".hidden/x.m4b"));
    copyFixture("book.m4b", join(importDir, "Ann/.x.m4b"));
    copyFixture("book.m4b", join(importDir, "Novel/novel.epub"));
    expect(await groups()).toEqual([]);
  });

  it("go on after any of them", async () => {
    put("A.m4b", "A");
    put("A/a.m4b", "One");
    put("A/b.m4b", "Two");
    put("A b/01.mp3", "Three");
    put("C/stray.mp3", "Four");
    put("C/D/01.mp3", "Five");
    const all = await groups();
    expect(all).toHaveLength(6);
    for (const [index, [, key]] of all.entries()) {
      expect(await groups(key as string)).toEqual(all.slice(index + 1));
    }
  });
});

describe("findAudioGroup", () => {
  it("finds each audiobook by its key", async () => {
    put("Ann/Emma/01.mp3", "Emma");
    put("Books/a.m4b", "Emma");
    put("Books/b.m4b", "Dune");
    for (const key of ["Ann/Emma/", "Books/b.m4b"]) {
      expect(await findAudioGroup(importDir, key)).toMatchObject({ key });
    }
  });

  it.each(["../x.m4b", ".hidden/", "Unknown/", "", "Ann/", "Ann/Emma"])(
    "knows no %s",
    async (key) => {
      put("Ann/Emma/01.mp3", "Emma");
      put(".hidden/01.mp3", "Hidden");
      await expect(findAudioGroup(importDir, key)).rejects.toMatchObject({
        code: "not_found",
      });
    },
  );
});
