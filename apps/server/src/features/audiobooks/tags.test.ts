import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copyWithToneTags } from "../../test/audio.ts";
import { describeAudiobook, readTags, type Tags } from "./tags.ts";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "tags-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe("readTags", () => {
  it("reads what Libation writes", async () => {
    const file = join(folder, "book.m4b");
    copyWithToneTags(
      "book.m4b",
      file,
      {
        SERIES: "Discworld",
        PART: "8",
        SUBTITLE: "A Novel",
        LANGUAGE: "English",
        AUDIBLE_ASIN: "B000000000",
      },
      { "©nam": "Guards! Guards!" },
    );
    const tags = await readTags(file);
    expect(tags).toMatchObject({
      title: "Guards! Guards!",
      album: "Spike Book",
      artists: ["Ada Author"],
      hasPicture: false,
      tone: {
        series: "Discworld",
        part: "8",
        subtitle: "A Novel",
        language: "English",
        asin: "B000000000",
      },
    });
    expect(tags.duration).toBeGreaterThan(0);
  });

  it("refuses a file that is no audio", async () => {
    const file = join(folder, "book.m4b");
    writeFileSync(file, "not audio");
    await expect(readTags(file)).rejects.toMatchObject({
      code: "unreadable_file",
    });
  });
});

const tags = (overrides: Partial<Tags>): Tags => ({
  title: null,
  album: null,
  artists: [],
  year: null,
  duration: 0,
  hasPicture: false,
  tone: {},
  ...overrides,
});
const asin = "B000000000";
const about = (overrides: Partial<Tags>, name = "Name", files = 1) =>
  describeAudiobook(tags(overrides), name, files);

it("refuses an M4B that is not whole yet, though its tags are", async () => {
  const whole = join(folder, "whole.m4b");
  copyWithToneTags("book.m4b", whole, {});
  const bytes = readFileSync(whole);
  // An `mdat` that goes on after the end, as while it is being copied.
  const cut = join(folder, "cut.m4b");
  const start = Buffer.from([0, 0, 0x10, 0, 0x6d, 0x64, 0x61, 0x74]);
  writeFileSync(cut, Buffer.concat([bytes, start]));
  await expect(readTags(whole)).resolves.toBeTruthy();
  await expect(readTags(cut)).rejects.toMatchObject({
    code: "unreadable_file",
  });
});

describe("describeAudiobook", () => {
  const dune = {
    title: "Dune",
    album: "Dune: A Novel (Unabridged)",
    tone: { asin },
  };

  it("takes the title of Libation's single file, not its album", () => {
    expect(about(dune).title).toBe("Dune");
  });

  it("takes the album of a book in several files", () => {
    expect(about(dune, "Name", 3).title).toBe("Dune: A Novel");
  });

  it.each([
    "Emma (Ungekürzt)",
    "Emma [unabridged]",
    "Emma (Texte intégral)",
    "Emma (Versión íntegra)",
    "Emma (Versione integrale)",
    "Emma (Onverkort)",
  ])("shortens %s", (album) => {
    expect(about({ album }).title).toBe("Emma");
  });

  it("falls back on the name without Audible's ID", () => {
    expect(about({}, "Emma [B000000000]").title).toBe("Emma");
    expect(about({}, "Emma [Part One]").title).toBe("Emma [Part One]");
  });

  it("splits the authors of Libation's files only", () => {
    const authorsOf = (artist: string, tone: Tags["tone"]) =>
      about({ artists: [artist], tone }).authors;
    expect(authorsOf("Ann Author, Bob Writer", { asin })).toEqual([
      "Ann Author",
      "Bob Writer",
    ]);
    expect(authorsOf("Le Guin, Ursula K.", {})).toEqual(["Le Guin, Ursula K."]);
  });

  it.each([
    ["8", 8],
    ["0.5", 0.5],
    ["1-3", null],
    [undefined, null],
  ])("reads the number %s in a series", (part, position) => {
    expect(about({ tone: { series: "Saga", part } }).series).toEqual({
      name: "Saga",
      position,
    });
  });

  it.each([
    ["English", "en"],
    ["german", "de"],
    ["de", "de"],
    ["Klingon", null],
  ])("reads the language %s", (language, code) => {
    expect(about({ tone: { language } }).language).toBe(code);
  });
});
