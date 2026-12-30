import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copyWithComposer, copyWithToneTags } from "../../test/audio.ts";
import { describeAudiobook, narratorsOf, readTags, type Tags } from "./tags.ts";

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

  it("cuts titles to what a book takes", async () => {
    const file = join(folder, "book.m4b");
    copyWithToneTags(
      "book.m4b",
      file,
      {},
      { "©nam": "t".repeat(5000), "©alb": `${"a".repeat(499)} tail` },
    );
    await expect(readTags(file)).resolves.toMatchObject({
      title: "t".repeat(500),
      album: "a".repeat(499),
    });
  });

  it.each([
    ["as Libation names it", { "©des": "The Watch." }],
    ["as other programs do", { desc: "The Watch." }],
    ["the long one", { desc: "The", ldes: "The Watch." }],
    ["without its markup", { "©des": "<p>The Watch.</p>" }],
  ])("reads the description %s", async (_, common) => {
    const file = join(folder, "book.m4b");
    copyWithToneTags("book.m4b", file, {}, common);
    expect((await readTags(file)).description).toBe("The Watch.");
  });

  it("reads the genres but takes no comment for a description", async () => {
    const file = join(folder, "book.m4b");
    copyWithToneTags(
      "book.m4b",
      file,
      {},
      { "©gen": "Krimis, Satire", "©cmt": "Ripped at 64 kbit/s" },
    );
    const tags = await readTags(file);
    expect(tags.genres).toEqual(["Krimis", "Satire"]);
    expect(tags.description).toBeNull();
  });

  it("refuses a file that is no audio", async () => {
    const file = join(folder, "book.m4b");
    writeFileSync(file, "not audio");
    await expect(readTags(file)).rejects.toMatchObject({
      code: "unreadable_file",
    });
  });
});

describe("narrators", () => {
  const read = async (file: string) => {
    const { narrators } = await readTags(file);
    return narrators;
  };

  const m4b = (common: Record<string, string>, tone = {}) => {
    const file = join(folder, "book.m4b");
    copyWithToneTags("book.m4b", file, tone, common);
    return read(file);
  };

  it("are an M4B's ©nrt", async () => {
    await expect(
      m4b({ "©nrt": "Nora Narrator", "©wrt": "Walt Writer" }),
    ).resolves.toEqual(["Nora Narrator"]);
  });

  it("are its ©wrt without one", async () => {
    await expect(m4b({ "©wrt": "Walt Writer" })).resolves.toEqual([
      "Walt Writer",
    ]);
  });

  it("are an MP3's composer", async () => {
    const file = join(folder, "one.mp3");
    copyWithComposer("01 one.mp3", file, "Nora Narrator");
    await expect(read(file)).resolves.toEqual(["Nora Narrator"]);
  });

  it("are several where Libation joins them", async () => {
    await expect(
      m4b({ "©nrt": "Ann One, Bob Two" }, { AUDIBLE_ASIN: asin }),
    ).resolves.toEqual(["Ann One", "Bob Two"]);
  });

  it("are not who only wrote or read the introduction", async () => {
    await expect(
      m4b(
        { "©nrt": "Nora Narrator, Walt Writer (introduction)" },
        { AUDIBLE_ASIN: asin },
      ),
    ).resolves.toEqual(["Nora Narrator"]);
  });

  it("are not split at commas by other taggers", async () => {
    await expect(m4b({ "©nrt": "Davis, Sammy" })).resolves.toEqual([
      "Davis, Sammy",
    ]);
  });

  it("are none without these tags", async () => {
    await expect(m4b({})).resolves.toEqual([]);
  });
});

const tags = (overrides: Partial<Tags>): Tags => ({
  title: null,
  album: null,
  artists: [],
  narrators: [],
  year: null,
  description: null,
  genres: [],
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

describe("too many and too long narrators", () => {
  it("are cut to what a book takes", () => {
    const names = [
      `${"x".repeat(199)} tail`,
      ...Array.from({ length: 150 }, (_, i) => `Reader ${i}`),
    ];
    const got = narratorsOf({
      "ID3v2.3": names.map((value) => ({ id: "TCOM", value })),
    });
    expect(got).toHaveLength(100);
    expect(got[0]).toBe("x".repeat(199));
  });
});

describe("a long cast in one tag", () => {
  it("is split at its commas", () => {
    const cast = Array.from({ length: 30 }, (_, i) => `Voice Actor ${i + 1}`);
    const got = narratorsOf({
      "ID3v2.3": [{ id: "TCOM", value: cast.join(", ") }],
    });
    expect(got).toEqual(cast);
  });
});

describe("authors", () => {
  const names = Array.from({ length: 30 }, (_, i) => `Author Number ${i + 1}`);

  it("are split at the commas of a list too long for one name", () => {
    expect(about({ artists: [names.join(", ")] }).authors).toEqual(
      names.slice(0, 20),
    );
  });

  it("are cut to what a book takes", () => {
    const { authors } = about({ artists: ["x".repeat(5000), ...names] });
    expect(authors).toEqual(["x".repeat(200), ...names.slice(0, 19)]);
  });

  it.each([
    "Bob Writer - introduction",
    "Bob Writer – Foreword",
    "Bob Writer (Vorwort)",
    "Bob Writer - pre\u0301face",
    "Bob Writer [nawoord]",
  ])("are not %s", (other) => {
    const artists = [`Ann Author, ${other}`];
    expect(about({ artists, tone: { asin } }).authors).toEqual(["Ann Author"]);
  });

  it("are those of an introduction when there is nobody else", () => {
    const artists = ["Bob Writer - introduction"];
    expect(about({ artists }).authors).toEqual(artists);
    expect(about({ artists: ["Ann Foreword"] }).authors).toEqual([
      "Ann Foreword",
    ]);
  });

  it("are not split at a comma that is part of a name", () => {
    expect(about({ artists: ["Davis, Sammy"] }).authors).toEqual([
      "Davis, Sammy",
    ]);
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

  it.each(["Dune: A Novel (Unabridged)", "Dune - a novel", "Dune"])(
    "leaves the subtitle out of the title %s",
    (album) => {
      const tone = { asin, subtitle: "A Novel" };
      expect(about({ album, tone }, "Name", 3)).toMatchObject({
        title: "Dune",
        subtitle: "A Novel",
      });
    },
  );

  it("keeps a title that ends as its subtitle does", () => {
    const tone = { asin, subtitle: "Novel" };
    expect(about({ album: "The Novel", tone }, "Name", 3).title).toBe(
      "The Novel",
    );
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
    ["10001", null],
    [undefined, null],
  ])("reads the number %s in a series", (part, position) => {
    expect(about({ tone: { series: "Saga", part } }).series).toEqual({
      name: "Saga",
      position,
    });
  });

  it.each([
    ["3844926364", "9783844926361"],
    ["B002V5BLIK", null],
    ["3844926365", null],
    [undefined, null],
  ])("takes the Audible number %s for an ISBN if it is one", (asin, isbn13) => {
    expect(about({ tone: { asin } }).isbn13).toBe(isbn13);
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
