import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import {
  type BookNames,
  defaultPatterns,
  type FilePatterns,
  patternLayouts,
} from "@hootshelf/core";
import { eq } from "drizzle-orm";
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
import { bookNames, freeEbookPath, holdName, placeAudiobook } from "./names.ts";

async function setup() {
  const app = createTestApp();
  await app.setupAdmin();
  /** Creates the files and their folders in `root`. */
  const putIn = (root: string, ...paths: string[]) => {
    for (const path of paths) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), "bytes");
    }
  };
  const put = (...paths: string[]) => putIn(app.ebookDir, ...paths);
  return { ...app, put, putIn };
}

type App = Awaited<ReturnType<typeof setup>>;

const addRow = ({ db }: App, path: string, format: "epub" | "audio") =>
  db
    .insert(bookFile)
    .values({
      bookId: bareBook(db, { title: path }),
      format,
      path,
      size: 1,
      sha256: path,
      uploadSha256: path,
    })
    .returning()
    .get();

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
    const { db, paths, ebookDir, put } = await setup();
    const id = bareBook(db, { title: "Dune", authors: ["Frank Herbert"] });
    const free = (current?: { id: string; path: string }) =>
      freeEbookPath(
        db,
        paths,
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
    renameSync(
      join(ebookDir, "Herbert, Frank/Dune.epub"),
      join(ebookDir, "Herbert, Frank/DUNE.epub"),
    );
    expect(free({ id: "own", path: "Herbert, Frank/DUNE.epub" })).toBe(
      "Herbert, Frank/Dune.epub",
    );
  });
});

describe("e-books and audiobooks in one folder", () => {
  it("leads an e-book past an audiobook's own folder", async () => {
    const app = await setup();
    const { db, ebookDir, audiobookDir, paths } = app;
    addRow(app, "herbert, frank/dune", "audio");
    const id = bareBook(db, { title: "Dune", authors: ["Frank Herbert"] });
    const free = (audiobooks: string) =>
      freeEbookPath(
        db,
        { ...paths, audiobookDir: audiobooks },
        bookNames(db, id),
        "{author_sort}/{title}/{title}",
        "epub",
      );
    // As for one folder that has two names, by a link or a second mount.
    const link = join(paths.dataDir, "link");
    symlinkSync(ebookDir, link);

    expect(free(audiobookDir)).toBe("Herbert, Frank/Dune/Dune.epub");
    expect(free(ebookDir)).toBe("Herbert, Frank/Dune (2)/Dune.epub");
    expect(free(link)).toBe("Herbert, Frank/Dune (2)/Dune.epub");

    const release = holdName(ebookDir, "Herbert, Frank/Dune (2)");
    expect(free(ebookDir)).toBe("Herbert, Frank/Dune (3)/Dune.epub");
    release();
  });

  it("leads an e-book past the folders for uploads and imports", async () => {
    const { db, ebookDir, audiobookDir } = await setup();
    const free = (title: string, audiobooks: string) =>
      freeEbookPath(
        db,
        { ebookDir, audiobookDir: audiobooks },
        bookNames(db, bareBook(db, { title })),
        "{title}/{title}",
        "epub",
      );

    expect(free("_Import", ebookDir)).toBe("_Import (2)/_Import.epub");
    expect(free("_uploads", ebookDir)).toBe("_uploads (2)/_uploads.epub");
    expect(free("_Import", audiobookDir)).toBe("_Import (2)/_Import.epub");
    expect(free("_uploads", audiobookDir)).toBe("_uploads/_uploads.epub");
  });
});

describe("a free place for an audiobook", () => {
  const dune: BookNames = {
    author: "Frank Herbert",
    authorSort: "Herbert, Frank",
    title: "Dune",
    series: null,
    number: null,
    year: null,
    language: null,
  };
  const messiah = { ...dune, title: "Dune Messiah", series: "Dune", number: 2 };
  const seriesLayout = patternLayouts.find(({ id }) => id === "series")
    ?.patterns as FilePatterns;
  const m4b = [{ title: "Dune", ending: ".m4b" }];
  const mp3s = [
    { title: "One", ending: ".mp3" },
    { title: "Two", ending: ".mp3" },
  ];

  async function audiobooks() {
    const app = await setup();
    const place = (
      files: Partial<Parameters<typeof placeAudiobook>[4]>,
      {
        names = dune,
        patterns = {},
        current,
      }: {
        names?: BookNames;
        patterns?: Partial<FilePatterns>;
        current?: Parameters<typeof placeAudiobook>[5];
      } = {},
    ) =>
      placeAudiobook(
        app.db,
        app.audiobookDir,
        names,
        { ...defaultPatterns, ...patterns },
        { tracks: m4b, others: [], ...files },
        current,
      );
    return {
      ...app,
      place,
      put: (...paths: string[]) => app.putIn(app.audiobookDir, ...paths),
      row: (path: string, format: "epub" | "audio" = "audio") =>
        addRow(app, path, format),
    };
  }

  it("puts a single file into the author's folder", async () => {
    const { place } = await audiobooks();
    expect(place({})).toEqual({
      path: "Herbert, Frank/Dune.m4b",
      tracks: ["Herbert, Frank/Dune.m4b"],
      others: [],
    });
  });

  it("gives a single file with a cover a folder", async () => {
    const { place } = await audiobooks();
    expect(place({ others: ["cover.jpg"] })).toEqual({
      path: "Herbert, Frank/Dune",
      tracks: ["Herbert, Frank/Dune/Dune.m4b"],
      others: ["Herbert, Frank/Dune/cover.jpg"],
    });
  });

  it("ignores what the system puts beside a single file", async () => {
    const { place } = await audiobooks();
    expect(place({ others: [".DS_Store", "@eaDir/x"] })).toEqual(place({}));
  });

  it("names several files by their tracks and lets the others keep their names", async () => {
    const { place } = await audiobooks();
    expect(place({ tracks: mp3s, others: ["notes.txt", "Art/a.jpg"] })).toEqual(
      {
        path: "Herbert, Frank/Dune",
        tracks: [
          "Herbert, Frank/Dune/01 - One.mp3",
          "Herbert, Frank/Dune/02 - Two.mp3",
        ],
        others: [
          "Herbert, Frank/Dune/notes.txt",
          "Herbert, Frank/Dune/Art/a.jpg",
        ],
      },
    );
  });

  it("numbers a folder that a series uses", async () => {
    const { place, put } = await audiobooks();
    put("Herbert, Frank/Dune/02 - Dune Messiah.m4b");
    expect(place({ tracks: mp3s }).path).toBe("Herbert, Frank/Dune (2)");
  });

  it("numbers only the folder of a single file with others", async () => {
    const { place, put } = await audiobooks();
    put("Herbert, Frank/Dune/02 - Dune Messiah.m4b");
    expect(place({ others: ["cover.jpg"] }).tracks).toEqual([
      "Herbert, Frank/Dune (2)/Dune.m4b",
    ]);
  });

  it("does not lead a path through another audiobook's folder", async () => {
    const { place, row } = await audiobooks();
    const options = { names: messiah, patterns: seriesLayout };
    row("herbert, frank/DUNE");
    expect(place({}, options).path).toBe(
      "Herbert, Frank/Dune (2)/02 - Dune Messiah.m4b",
    );
    row("Herbert, Frank/Dune (2)");
    expect(place({ tracks: mp3s }, options).path).toBe(
      "Herbert, Frank/Dune (3)/02 - Dune Messiah",
    );
  });

  it("does not lead a path through a file", async () => {
    const { place, put } = await audiobooks();
    put("Herbert, Frank/Dune");
    expect(place({}, { names: messiah, patterns: seriesLayout }).path).toBe(
      "Herbert, Frank/Dune (2)/02 - Dune Messiah.m4b",
    );
  });

  it("shares a series' folder", async () => {
    const { place, put, row } = await audiobooks();
    put("Herbert, Frank/Dune/01 - Dune.m4b");
    row("Herbert, Frank/Dune/01 - Dune.m4b");
    expect(place({}, { names: messiah, patterns: seriesLayout }).path).toBe(
      "Herbert, Frank/Dune/02 - Dune Messiah.m4b",
    );
  });

  it("numbers what a row has although its file is missing", async () => {
    const { place, row } = await audiobooks();
    row("Herbert, Frank/Dune/02 - Dune Messiah.m4b");
    row("Herbert, Frank/Dune (2)", "epub");
    expect(place({ tracks: mp3s }).path).toBe("Herbert, Frank/Dune (3)");
  });

  it("keeps its own place", async () => {
    const { place, put, row } = await audiobooks();
    const single = place({});
    const several = place({ tracks: mp3s, others: ["notes.txt"] });
    put(...several.tracks, ...several.others, single.path);
    const file = row(single.path);
    expect(place({}, { current: { ...single, id: file.id } })).toEqual(single);
    const folder = row(several.path);
    expect(
      place(
        { tracks: mp3s, others: ["notes.txt"] },
        { current: { ...several, id: folder.id } },
      ),
    ).toEqual(several);
  });

  it("keeps a single file where it is although its row names the folder", async () => {
    const { place, put, row } = await audiobooks();
    const path = "Herbert, Frank/Dune/Dune.m4b";
    put(path);
    const { id } = row("Herbert, Frank/Dune");
    const current = { id, path: "Herbert, Frank/Dune", tracks: [path] };
    expect(
      place(
        {},
        {
          patterns: { audiobook: "{author_sort}/{title}/{title}" },
          current,
        },
      ).path,
    ).toBe(path);
  });

  it("takes its own name in other letters, but not another file's", async () => {
    const { place, put, row, audiobookDir } = await audiobooks();
    put("herbert, frank/dune.m4b");
    const { id, path } = row("herbert, frank/dune.m4b");
    const own = { current: { id, path, tracks: [path] } };
    expect(place({}, own).path).toBe("Herbert, Frank/Dune.m4b");
    if (existsSync(join(audiobookDir, "Herbert, Frank"))) return;

    // Only a disk that tells the letters apart holds both.
    put("Herbert, Frank/Dune.m4b");
    expect(place({}, own).path).toBe("Herbert, Frank/Dune (2).m4b");
  });

  it("does not take the name of a link that leads nowhere", async () => {
    const { place, audiobookDir } = await audiobooks();
    mkdirSync(join(audiobookDir, "Herbert, Frank"));
    symlinkSync("nowhere", join(audiobookDir, "Herbert, Frank/Dune.m4b"));
    expect(place({}).path).toBe("Herbert, Frank/Dune (2).m4b");
  });

  it("does not take the top-level names _import and _uploads", async () => {
    const { place } = await audiobooks();
    for (const title of ["_import", "_Uploads"]) {
      const names = { ...dune, title };
      expect(
        place(
          { tracks: mp3s },
          { names, patterns: { tracks: "{title}/{track}" } },
        ).tracks,
      ).toEqual([`${title} (2)/01.mp3`, `${title} (2)/02.mp3`]);
      expect(
        place({}, { names, patterns: { audiobook: "{title}/x{title}" } }).path,
      ).toBe(`${title} (2)/x${title}.m4b`);
      expect(place({}, { names }).path).toBe(`Herbert, Frank/${title}.m4b`);
    }
  });

  it("keeps both of two tracks with the same name", async () => {
    const { place } = await audiobooks();
    const tracks = [1, 2].map(() => ({
      title: "a".repeat(120),
      ending: ".mp3",
    }));
    const { path, tracks: placed } = place(
      { tracks },
      { patterns: { tracks: "{title}/{track_title}{track}" } },
    );
    expect(placed).toEqual([
      `${path}/${"a".repeat(100)}.mp3`,
      `${path}/${"a".repeat(100)} (2).mp3`,
    ]);
  });

  it("numbers a track whose name one of the others has", async () => {
    const { place } = await audiobooks();
    expect(
      place({ tracks: mp3s, others: ["01 - ONE.mp3", "02 - Two.mp3/x.txt"] })
        .tracks,
    ).toEqual([
      "Herbert, Frank/Dune/01 - One (2).mp3",
      "Herbert, Frank/Dune/02 - Two (2).mp3",
    ]);
    expect(
      place(
        { tracks: mp3s, others: ["one"] },
        { patterns: { tracks: "{title}/{track_title}/{track}" } },
      ).tracks,
    ).toEqual(["Dune/One (2)/01.mp3", "Dune/Two/02.mp3"]);
  });

  describe("whose file has the name of another but for the ending", () => {
    const mp3 = [{ title: "Dune", ending: ".mp3" }];

    it.each(["Herbert, Frank/Dune.m4b", "herbert, frank/DUNE.M4B"])(
      "numbers it next to %s, by a row, a held name or a file",
      async (other) => {
        const { place, put, row, db, audiobookDir } = await audiobooks();
        const { id } = row(other);
        expect(place({ tracks: mp3 }).path).toBe("Herbert, Frank/Dune (2).mp3");
        db.delete(bookFile).where(eq(bookFile.id, id)).run();
        expect(place({ tracks: mp3 }).path).toBe("Herbert, Frank/Dune.mp3");

        const release = holdName(audiobookDir, other);
        expect(place({ tracks: mp3 }).path).toBe("Herbert, Frank/Dune (2).mp3");
        release();

        put(`Herbert, Frank/${basename(other)}`);
        expect(place({ tracks: mp3 }).path).toBe("Herbert, Frank/Dune (2).mp3");
        put("Herbert, Frank/dune (2).m4a");
        expect(place({ tracks: mp3 }).path).toBe("Herbert, Frank/Dune (3).mp3");
      },
    );

    it("numbers the second of two tracks", async () => {
      const { place } = await audiobooks();
      const tracks = [
        { title: "One", ending: ".mp3" },
        { title: "ONE", ending: ".m4b" },
        { title: "One", ending: ".M4A" },
      ];
      expect(
        place({ tracks }, { patterns: { tracks: "{title}/{track_title}" } })
          .tracks,
      ).toEqual(["Dune/One.mp3", "Dune/ONE (2).m4b", "Dune/One (3).M4A"]);
    });

    it("counts of the other files only the audio", async () => {
      const { place } = await audiobooks();
      const others = ["01 - One.txt", "02 - TWO.m4b", "01 - One/x.mp3"];
      expect(place({ tracks: mp3s, others })).toEqual({
        path: "Herbert, Frank/Dune",
        tracks: [
          "Herbert, Frank/Dune/01 - One.mp3",
          "Herbert, Frank/Dune/02 - Two (2).mp3",
        ],
        others: others.map((name) => `Herbert, Frank/Dune/${name}`),
      });
    });

    it.each(["Dune", "Dune.mp3"])(
      "lets a folder and a file share the name %s",
      async (title) => {
        const names = { ...dune, title };
        const folder = `Herbert, Frank/${title}`;
        const file = `${folder}.m4b`;

        const folderFirst = await audiobooks();
        folderFirst.put(`${folder}/01 - One.mp3`);
        folderFirst.row(folder);
        expect(folderFirst.place({}, { names }).path).toBe(file);

        const fileFirst = await audiobooks();
        fileFirst.put(file);
        fileFirst.row(file);
        expect(fileFirst.place({ tracks: mp3s }, { names }).path).toBe(folder);
      },
    );

    it("counts no folder on disk that is named like an audio file", async () => {
      const { place, put } = await audiobooks();
      put("Herbert, Frank/Dune.mp3/01 - One.mp3");
      expect(place({}).path).toBe("Herbert, Frank/Dune.m4b");
    });

    it("cuts only a known ending from a title with dots", async () => {
      const { place, put } = await audiobooks();
      const inPlace = (title: string) =>
        place({ tracks: mp3 }, { names: { ...dune, title } }).path;
      put("Herbert, Frank/Dr. No.m4b", "Herbert, Frank/Vol.1.m4b");
      expect(inPlace("Dr. No")).toBe("Herbert, Frank/Dr. No (2).mp3");
      expect(inPlace("Dr")).toBe("Herbert, Frank/Dr.mp3");
      expect(inPlace("Dr. Yes")).toBe("Herbert, Frank/Dr. Yes.mp3");
      expect(inPlace("Vol.1")).toBe("Herbert, Frank/Vol.1 (2).mp3");
      expect(inPlace("Vol.2")).toBe("Herbert, Frank/Vol.2.mp3");
      expect(inPlace("Vol")).toBe("Herbert, Frank/Vol.mp3");
    });

    it("does not count the book's own file, nor an e-book", async () => {
      const { place, put, row } = await audiobooks();
      put("Herbert, Frank/dune.m4b", "Herbert, Frank/Dune.epub");
      row("Herbert, Frank/Dune.epub", "epub");
      const { id, path } = row("Herbert, Frank/dune.m4b");
      const current = { id, path, tracks: [path] };
      expect(place({ tracks: mp3 }, { current }).path).toBe(
        "Herbert, Frank/Dune.mp3",
      );
      expect(place({}, { current }).path).toBe("Herbert, Frank/Dune.m4b");
    });
  });

  it("does not give two books the same place while one is copied", async () => {
    const { place, audiobookDir } = await audiobooks();
    const first = place({});
    const release = holdName(audiobookDir, first.path);
    expect(place({}).path).toBe("Herbert, Frank/Dune (2).m4b");
    release();
    expect(place({})).toEqual(first);

    const releaseFolder = holdName(audiobookDir, "Herbert, Frank/Dune");
    expect(place({}, { names: messiah, patterns: seriesLayout }).path).toBe(
      "Herbert, Frank/Dune (2)/02 - Dune Messiah.m4b",
    );
    releaseFolder();
  });
});

describe("removing empty folders", () => {
  it("keeps a folder that a held name leads through", async () => {
    const { audiobookDir } = await setup();
    mkdirSync(join(audiobookDir, "a/b"), { recursive: true });
    const release = holdName(audiobookDir, "a/b/c.m4b");

    await removeEmptyParents(audiobookDir, "a/b/gone.m4b");
    expect(existsSync(join(audiobookDir, "a/b"))).toBe(true);

    release();
    await removeEmptyParents(audiobookDir, "a/b/gone.m4b");
    expect(existsSync(join(audiobookDir, "a"))).toBe(false);
  });

  it("removes one that a held name only resembles", async () => {
    const { audiobookDir } = await setup();
    mkdirSync(join(audiobookDir, "Herbert, Frank"), { recursive: true });
    mkdirSync(join(audiobookDir, "herbert, frank"), { recursive: true });
    const areTwo = readdirSync(audiobookDir).filter((name) =>
      /^herbert, frank$/i.test(name),
    );
    const release = holdName(audiobookDir, "herbert, frank/Dune.m4b");

    await removeEmptyParents(audiobookDir, "Herbert, Frank/gone.m4b");
    release();
    // On a disk that ignores case, both names are the folder that waits.
    expect(existsSync(join(audiobookDir, "Herbert, Frank"))).toBe(
      areTwo.length === 1,
    );
    expect(existsSync(join(audiobookDir, "herbert, frank"))).toBe(true);
  });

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
