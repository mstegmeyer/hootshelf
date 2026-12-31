import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  copyFixture,
  copyWithAlbum,
  copyWithToneTags,
} from "../../test/audio.ts";
import { listFolder } from "../files/listing.ts";
import {
  audioGroupsAfter,
  audioGroupsByName,
  findAudioGroup,
} from "./groups.ts";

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

  it("are told apart by Audible's ID, whatever their albums say", async () => {
    for (const [name, asin] of [
      ["a.m4b", "B000000001"],
      ["b.m4b", "B000000002"],
    ] as const) {
      copyWithToneTags(
        "book.m4b",
        join(importDir, "Books", name),
        { AUDIBLE_ASIN: asin },
        { "©alb": "Same" },
      );
    }
    expect(await groups()).toEqual([
      ["file", "Books/a.m4b", 1],
      ["file", "Books/b.m4b", 1],
    ]);
  });

  it("keep titles that end with a part apart", async () => {
    put("Plays/a.m4b", "Henry IV, Part 1");
    put("Plays/b.m4b", "Henry IV, Part 2");
    expect(await groups()).toEqual([
      ["file", "Plays/a.m4b", 1],
      ["file", "Plays/b.m4b", 1],
    ]);
  });

  it("are told apart by title when M4Bs name no album", async () => {
    for (const title of ["Emma", "Dune"]) {
      const file = join(importDir, "Books", `${title}.m4b`);
      copyWithToneTags("book.m4b", file, {}, { "©nam": title, "©alb": "" });
    }
    expect(await groups()).toEqual([
      ["file", "Books/Dune.m4b", 1],
      ["file", "Books/Emma.m4b", 1],
    ]);
  });

  it.each([
    ["Emma (Disc 1 of 2)", "Emma (Disc 2 of 2)"],
    ["Emma (Disc 1) (Unabridged)", "Emma (Disc 2) (Unabridged)"],
    ["Emma, Part 1", "Emma, Part 2"],
  ])("take discs named %s together", async (one, two) => {
    put("Emma/CD 1/01.mp3", one);
    put("Emma/CD 2/01.mp3", two);
    expect(await groups()).toEqual([["folder", "Emma/", 2]]);
  });

  it("take one file alone when other books lie in its folder", async () => {
    put("Herbert/Dune.m4b", "Dune");
    copyFixture("book.m4b", join(importDir, "Herbert/Messiah/Messiah.aax"));
    expect(await groups()).toEqual([["file", "Herbert/Dune.m4b", 1]]);
  });

  it("leave several files with other books beside them to the user", async () => {
    put("Austen/01.mp3", "Emma");
    put("Austen/02.mp3", "Emma");
    copyFixture("book.m4b", join(importDir, "Austen/Persuasion.epub"));
    expect(await groups()).toEqual([["crowded", "Austen/", 2]]);
  });

  it("keep pictures and notes with their audiobook", async () => {
    put("Emma/01.mp3", "Emma");
    copyFixture("book.m4b", join(importDir, "Emma/Extras/map.jpg"));
    copyFixture("book.m4b", join(importDir, "Emma/Emma.pdf"));
    copyFixture("book.m4b", join(importDir, "Emma/01.vtt"));
    expect(await groups()).toEqual([["folder", "Emma/", 1]]);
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

describe("the audiobooks that names alone tell", () => {
  async function groupsByName() {
    const found = [];
    for await (const { kind, key, files } of audioGroupsByName(
      importDir,
      listFolder,
    )) {
      found.push([kind, key, files.length]);
    }
    return found;
  }
  const titles = ["Dune", "Emma", "Ilium", "Momo", "Persuasion", "Ubik"];

  it.each([
    [
      "books in folders of their own, discs and single files",
      7,
      () => {
        put("Ann/Emma/01.mp3", "Emma");
        put("Ann/Emma/02.mp3", "Emma");
        put("Ann/Persuasion/Persuasion.m4b", "Persuasion");
        put("Dune/CD 1/01.mp3", "Dune (Disc 1)");
        put("Dune/CD 2/01.mp3", "Dune (Disc 2)");
        put("Herbert/Dune.m4b", "Dune");
        copyFixture("book.m4b", join(importDir, "Herbert/Messiah/Messiah.aax"));
        put("Saga/One/01.mp3", "One");
        put("Saga/Two/01.mp3", "Two");
        put("Single.m4b", "Single");
      },
    ],
    [
      "several M4Bs in one folder",
      6,
      () => {
        for (const title of titles) put(`Libation/${title}.m4b`, title);
      },
    ],
    [
      "an M4B beside the folders of others",
      7,
      () => {
        put("Audible/Loose.m4b", "Loose");
        for (const title of titles) {
          put(`Audible/${title}/${title}.m4b`, title);
        }
      },
    ],
  ])("are those that tags tell for %s", async (_, count, fill) => {
    fill();
    expect(await groupsByName()).toEqual(await groups());
    expect(await groups()).toHaveLength(count);
  });

  it("are too many for a book in several M4Bs, too few below a loose MP3", async () => {
    for (const part of ["one", "two", "three"]) {
      put(`Split/${part}.m4b`, "Emma");
    }
    expect(await groups()).toEqual([["folder", "Split/", 3]]);
    expect(await groupsByName()).toHaveLength(3);

    rmSync(join(importDir, "Split"), { recursive: true });
    put("Ann/stray.mp3", "Stray");
    put("Ann/Dune/01.mp3", "Dune");
    put("Ann/Emma/01.mp3", "Emma");
    expect(await groups()).toHaveLength(3);
    expect(await groupsByName()).toEqual([["folder", "Ann/", 3]]);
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
