import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { type FilePatterns, patternLayouts } from "@hootshelf/core";
import { describe, expect, it, vi } from "vitest";
import { getMeta } from "../../db/meta.ts";
import { audioTrack, bookFile } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { removeBooks } from "../books/remove.ts";
import type { BookInput } from "../books/service.ts";
import { storeFilePatterns } from "../file-patterns/service.ts";
import {
  findMoves,
  nameCheckSettled,
  nameCheckStatus,
  queueNameCheck,
  resumeNameCheck,
  stopNameCheck,
} from "./check-names.ts";

const layoutOf = (id: "title" | "series" | "flat") =>
  patternLayouts.find((layout) => layout.id === id)?.patterns as FilePatterns;

async function setup() {
  const app = createTestApp();
  await app.setupAdmin();
  const { db, ebookDir, audiobookDir } = app;
  const write = (path: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, path);
    return path;
  };
  const addBook = (title: string, input: Partial<BookInput> = {}) =>
    bareBook(db, { title, authors: ["Frank Herbert"], ...input });
  /** A row with its file at `path`, whose content is its first place. */
  const addEbook = (bookId: string, path: string) => {
    write(join(ebookDir, path));
    db.insert(bookFile)
      .values({
        bookId,
        format: "epub",
        path,
        size: 1,
        sha256: path,
        uploadSha256: path,
      })
      .run();
  };
  const addAudiobook = (bookId: string, path: string, names: string[]) => {
    const { id } = db
      .insert(bookFile)
      .values({
        bookId,
        format: "audio",
        path,
        size: 1,
        sha256: path,
        uploadSha256: path,
      })
      .returning()
      .get();
    names.forEach((name, position) => {
      const track = `${path}/${name}`;
      write(join(audiobookDir, track));
      db.insert(audioTrack)
        .values({
          fileId: id,
          position,
          path: track,
          size: 1,
          duration: 1,
          sha256: track,
          title: `Part ${position + 1}`,
        })
        .run();
    });
  };
  /** Every row's path, with the tracks' of an audiobook, in the order added. */
  const rowPaths = () => [
    ...db
      .select()
      .from(bookFile)
      .all()
      .map((row) => row.path),
    ...db
      .select()
      .from(audioTrack)
      .all()
      .map((row) => row.path),
  ];
  const expectFilesThere = () => {
    for (const { format, path } of db.select().from(bookFile).all()) {
      if (format === "epub") {
        expect(existsSync(join(ebookDir, path))).toBe(true);
      }
    }
    for (const { path } of db.select().from(audioTrack).all()) {
      expect(existsSync(join(audiobookDir, path))).toBe(true);
    }
  };
  const isChecked = () => getMeta(db, "files.names_checked") === "1";
  return {
    ...app,
    addBook,
    addEbook,
    addAudiobook,
    rowPaths,
    expectFilesThere,
    isChecked,
  };
}

type App = Awaited<ReturnType<typeof setup>>;

/** Three e-books and two audiobooks at the places of the default patterns. */
function addLibrary({ addBook, addEbook, addAudiobook }: App) {
  const author = "Herbert, Frank";
  const inSeries = { seriesName: "Saga", seriesPosition: 1 };
  const ids = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"].map((title) =>
    addBook(title, inSeries),
  );
  const [a, b, c, d, e] = ids as [string, string, string, string, string];
  addEbook(a, `${author}/Alpha.epub`);
  addEbook(b, `${author}/Beta.epub`);
  addEbook(c, `${author}/Gamma.epub`);
  addAudiobook(d, `${author}/Delta`, ["01 - Part 1.mp3", "02 - Part 2.mp3"]);
  addAudiobook(e, `${author}/Epsilon`, ["01 - Part 1.mp3", "02 - Part 2.mp3"]);
  return ids;
}

const inSeriesLayout = [
  "Herbert, Frank/Saga/01 - Alpha.epub",
  "Herbert, Frank/Saga/01 - Beta.epub",
  "Herbert, Frank/Saga/01 - Gamma.epub",
  "Herbert, Frank/Saga/01 - Delta",
  "Herbert, Frank/Saga/01 - Epsilon",
  "Herbert, Frank/Saga/01 - Delta/01 - Part 1.mp3",
  "Herbert, Frank/Saga/01 - Delta/02 - Part 2.mp3",
  "Herbert, Frank/Saga/01 - Epsilon/01 - Part 1.mp3",
  "Herbert, Frank/Saga/01 - Epsilon/02 - Part 2.mp3",
];

async function check(app: App, bookIds?: string[]) {
  queueNameCheck(app, bookIds);
  await nameCheckSettled(app.db);
}

describe("what would move", () => {
  it("lists the files with their new places and changes nothing", async () => {
    const app = await setup();
    const [a, , , d] = addLibrary(app);
    const before = app.rowPaths();

    const found = await findMoves(app.db, app.paths, layoutOf("series"), [
      a as string,
      d as string,
    ]);

    expect(found).toEqual({
      moves: [
        {
          bookId: a,
          kind: "ebook",
          from: "Herbert, Frank/Alpha.epub",
          to: "Herbert, Frank/Saga/01 - Alpha.epub",
        },
        {
          bookId: d,
          kind: "audiobook",
          from: "Herbert, Frank/Delta/01 - Part 1.mp3",
          to: "Herbert, Frank/Saga/01 - Delta/01 - Part 1.mp3",
        },
      ],
      missing: [],
    });
    expect(app.rowPaths()).toEqual(before);
    app.expectFilesThere();
  });
});

describe("bringing all books in line", () => {
  it("moves everything after new patterns", async () => {
    const app = await setup();
    addLibrary(app);
    storeFilePatterns(app.db, layoutOf("series"));

    await check(app);

    expect(app.rowPaths()).toEqual(inSeriesLayout);
    app.expectFilesThere();
    expect(nameCheckStatus(app.db)).toEqual({ moving: null, notMoved: 0 });
    expect(app.isChecked()).toBe(true);
  });

  it("needs no number after switching back", async () => {
    const app = await setup();
    const id = app.addBook("Dune", { seriesName: "Dune", seriesPosition: 1 });
    app.addAudiobook(id, "Herbert, Frank/Dune", [
      "01 - Part 1.mp3",
      "02 - Part 2.mp3",
    ]);
    storeFilePatterns(app.db, layoutOf("series"));
    await check(app);
    expect(app.rowPaths()[0]).toBe("Herbert, Frank/Dune/01 - Dune");

    storeFilePatterns(app.db, layoutOf("title"));
    await check(app);

    expect(app.rowPaths()[0]).toBe("Herbert, Frank/Dune");
    app.expectFilesThere();
    expect(existsSync(join(app.audiobookDir, "Herbert, Frank/Dune (2)"))).toBe(
      false,
    );
  });

  it("goes on after a stop", async () => {
    const app = await setup();
    addLibrary(app);
    storeFilePatterns(app.db, layoutOf("series"));
    queueNameCheck(app);
    while (nameCheckStatus(app.db).moving?.done === 0) await setImmediate();

    await stopNameCheck(app.db);

    expect(app.rowPaths()).not.toEqual(inSeriesLayout);
    expect(app.isChecked()).toBe(false);
    app.expectFilesThere();

    resumeNameCheck(app);
    await nameCheckSettled(app.db);

    expect(app.rowPaths()).toEqual(inSeriesLayout);
    app.expectFilesThere();
    expect(app.isChecked()).toBe(true);
  });

  it("starts nothing once it is stopped", async () => {
    const app = await setup();
    addLibrary(app);
    await stopNameCheck(app.db);
    storeFilePatterns(app.db, layoutOf("series"));

    queueNameCheck(app);

    expect(nameCheckStatus(app.db).moving).toBeNull();
    expect(app.isChecked()).toBe(false);
  });

  it("adds the books asked for during a run", async () => {
    const app = await setup();
    const [a, b] = addLibrary(app) as [string, string];
    await check(app);
    storeFilePatterns(app.db, layoutOf("series"));

    queueNameCheck(app, [a]);
    queueNameCheck(app, [b]);
    await nameCheckSettled(app.db);

    expect(app.rowPaths().slice(0, 3)).toEqual([
      "Herbert, Frank/Saga/01 - Alpha.epub",
      "Herbert, Frank/Saga/01 - Beta.epub",
      "Herbert, Frank/Gamma.epub",
    ]);
    expect(app.isChecked()).toBe(true);
  });

  it("checks all books when an earlier run is unfinished", async () => {
    const app = await setup();
    const [a] = addLibrary(app) as [string];
    storeFilePatterns(app.db, layoutOf("series"));

    await check(app, [a]);

    expect(app.rowPaths()).toEqual(inSeriesLayout);
  });

  it("leaves everything when the folder is not mounted", async () => {
    const app = await setup();
    addLibrary(app);
    storeFilePatterns(app.db, layoutOf("series"));
    const before = app.rowPaths();
    const away = `${app.audiobookDir}-away`;
    renameSync(app.audiobookDir, away);

    await check(app);

    expect(app.rowPaths().slice(3)).toEqual(before.slice(3));
    expect(nameCheckStatus(app.db)).toEqual({ moving: null, notMoved: 2 });
    expect(app.isChecked()).toBe(false);

    renameSync(away, app.audiobookDir);
    resumeNameCheck(app);
    await nameCheckSettled(app.db);

    expect(app.rowPaths()).toEqual(inSeriesLayout);
    expect(nameCheckStatus(app.db).notMoved).toBe(0);
    app.expectFilesThere();
  });

  it.skipIf(process.getuid?.() === 0)(
    "goes on when a book cannot be moved",
    async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const app = await setup();
      addLibrary(app);
      const locked = app.addBook("Emma", { authors: ["Jane Austen"] });
      app.addEbook(locked, "Austen, Jane/Emma.epub");
      storeFilePatterns(app.db, layoutOf("flat"));
      const folder = join(app.ebookDir, "Austen, Jane");
      chmodSync(folder, 0o555);

      try {
        await check(app);
      } finally {
        chmodSync(folder, 0o755);
      }

      expect(nameCheckStatus(app.db)).toEqual({ moving: null, notMoved: 1 });
      expect(app.isChecked()).toBe(false);
      expect(app.rowPaths()).toContain("Austen, Jane/Emma.epub");
      expect(app.rowPaths()).toContain("Herbert, Frank - Alpha.epub");
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0]?.[0]).toContain(locked);
      warn.mockRestore();
    },
  );

  it("goes on when a book is deleted on the way to it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = await setup();
    const last = addLibrary(app)[4] as string;
    storeFilePatterns(app.db, layoutOf("series"));
    queueNameCheck(app);
    while (nameCheckStatus(app.db).moving?.total === 0) await setImmediate();

    await removeBooks(app.db, app.paths, [last]);
    await nameCheckSettled(app.db);

    expect(nameCheckStatus(app.db)).toEqual({ moving: null, notMoved: 0 });
    expect(app.isChecked()).toBe(true);
    app.expectFilesThere();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("moves the audiobooks of a version before patterns once", async () => {
    const app = await setup();
    const id = app.addBook("Dune");
    app.addAudiobook(id, "Herbert, Frank/Dune", ["track.mp3"]);

    resumeNameCheck(app);
    await nameCheckSettled(app.db);

    expect(app.rowPaths()).toEqual([
      "Herbert, Frank/Dune.mp3",
      "Herbert, Frank/Dune.mp3",
    ]);
    expect(
      readFileSync(join(app.audiobookDir, "Herbert, Frank/Dune.mp3"), "utf8"),
    ).toContain("track.mp3");

    resumeNameCheck(app);
    expect(nameCheckStatus(app.db).moving).toBeNull();
  });
});
