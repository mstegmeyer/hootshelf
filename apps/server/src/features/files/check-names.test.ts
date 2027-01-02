import {
  chmodSync,
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setImmediate, setTimeout } from "node:timers/promises";
import { type FilePatterns, patternLayouts } from "@hootshelf/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getMeta } from "../../db/meta.ts";
import { audioTrack, bookFile } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import {
  addAudiobook as addAudiobookTo,
  addEbook as addEbookTo,
  bareBook,
} from "../../test/books.ts";
import { audiobookTurn } from "../audiobooks/store.ts";
import { removeBooks } from "../books/remove.ts";
import type { BookInput } from "../books/service.ts";
import { storeFilePatterns } from "../file-patterns/service.ts";
import { updateFilePatterns } from "../file-patterns/settings.ts";
import {
  findMoves,
  nameCheckSettled,
  nameCheckStatus,
  queueNameCheck,
  resumeNameCheck,
  stopNameCheck,
} from "./check-names.ts";
import { inTurn } from "./turns.ts";

/** Told of every turn that is asked for, to act at that moment. */
const turns = vi.hoisted((): { onAsk?: (key: string) => void } => ({}));
vi.mock("./turns.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("./turns.ts")>();
  return {
    ...real,
    inTurn: <T>(key: string, work: () => Promise<T>) => {
      turns.onAsk?.(key);
      return real.inTurn(key, work);
    },
  };
});
afterEach(() => {
  turns.onAsk = undefined;
});

/** Keeps the turn, as storing a file does, until the returned function. */
function holdTurn(key: string, whenLetGo: () => void = () => {}) {
  const held = Promise.withResolvers<void>();
  const turn = inTurn(key, () => held.promise.then(whenLetGo));
  return () => {
    held.resolve();
    return turn;
  };
}

const layoutOf = (id: "title" | "series" | "flat") =>
  patternLayouts.find((layout) => layout.id === id)?.patterns as FilePatterns;

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const { db, ebookDir, audiobookDir } = app;
  const addBook = (title: string, input: Partial<BookInput> = {}) =>
    bareBook(db, { title, authors: ["Frank Herbert"], ...input });
  const addEbook = (bookId: string, path: string) =>
    addEbookTo(db, ebookDir, bookId, path);
  const addAudiobook = (bookId: string, path: string, names?: string[]) =>
    addAudiobookTo(db, audiobookDir, bookId, path, names);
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
    token,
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

/** A file beside the tracks, so that looking needs the folder's content. */
const addExtra = (folder: string) =>
  writeFileSync(join(folder, "cover.jpg"), "cover");

async function check(app: App, bookIds?: string[]) {
  queueNameCheck(app, bookIds);
  await nameCheckSettled(app.db);
}

describe("what would move", () => {
  it("lists the files with their new places and changes nothing", async () => {
    const app = await setup();
    const [a, , , d] = addLibrary(app);
    const before = app.rowPaths();

    const moves = await findMoves(app.db, app.paths, layoutOf("series"));

    expect(moves).toHaveLength(5);
    expect(moves).toContainEqual({
      bookId: a,
      kind: "ebook",
      from: "Herbert, Frank/Alpha.epub",
      to: "Herbert, Frank/Saga/01 - Alpha.epub",
    });
    expect(moves).toContainEqual({
      bookId: d,
      kind: "audiobook",
      from: "Herbert, Frank/Delta/01 - Part 1.mp3",
      to: "Herbert, Frank/Saga/01 - Delta/01 - Part 1.mp3",
    });
    expect(app.rowPaths()).toEqual(before);
    app.expectFilesThere();
  });

  it("does not wait for the books' turns", async () => {
    const app = await setup();
    const [a] = addLibrary(app) as [string];
    const releases = [holdTurn(a), holdTurn(audiobookTurn(a))];

    const moves = await findMoves(app.db, app.paths, layoutOf("series"));

    expect(moves).toHaveLength(5);
    await Promise.all(releases.map((release) => release()));
  });

  it("names the first file that changes", async () => {
    const app = await setup();
    const id = app.addBook("Dune");
    app.addAudiobook(id, "Herbert, Frank/Dune", [
      "01 - Part 1.mp3",
      "second.mp3",
    ]);

    const moves = await findMoves(app.db, app.paths, layoutOf("title"));

    expect(moves).toEqual([
      {
        bookId: id,
        kind: "audiobook",
        from: "Herbert, Frank/Dune/second.mp3",
        to: "Herbert, Frank/Dune/02 - Part 2.mp3",
      },
    ]);
  });

  it.skipIf(process.getuid?.() === 0)(
    "passes over a book it cannot look at without a word",
    async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const app = await setup();
      addLibrary(app);
      const folder = join(app.audiobookDir, "Herbert, Frank/Delta");
      addExtra(folder);
      chmodSync(folder, 0o000);

      try {
        expect(
          await findMoves(app.db, app.paths, layoutOf("series")),
        ).toHaveLength(4);
      } finally {
        chmodSync(folder, 0o755);
      }

      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    },
  );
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

  it.each([
    ["e-book", (id: string) => id],
    ["audiobook", audiobookTurn],
  ])(
    "waits for the %s of a book that is being stored",
    async (kind, turnOf) => {
      const app = await setup();
      const id = app.addBook("Dune", { seriesName: "Saga" });
      const release = holdTurn(turnOf(id), () => {
        // Committed at the place chosen before the patterns changed.
        if (kind === "e-book") app.addEbook(id, "Herbert, Frank/Dune.epub");
        else app.addAudiobook(id, "Herbert, Frank/Dune", ["01 - Part 1.mp3"]);
      });
      storeFilePatterns(app.db, layoutOf("series"));
      queueNameCheck(app);
      await setTimeout(50);

      await release();
      await nameCheckSettled(app.db);

      expect(app.rowPaths()[0]).toMatch(/^Herbert, Frank\/Saga\/Dune/);
      app.expectFilesThere();
      expect(app.isChecked()).toBe(true);
    },
  );

  it("follows patterns that change during a run", async () => {
    const app = await setup();
    addLibrary(app);
    storeFilePatterns(app.db, layoutOf("series"));
    queueNameCheck(app);
    while (nameCheckStatus(app.db).moving?.done === 0) await setImmediate();

    storeFilePatterns(app.db, layoutOf("flat"));
    queueNameCheck(app);
    await nameCheckSettled(app.db);

    expect(app.rowPaths().slice(0, 3)).toEqual([
      "Herbert, Frank - Alpha.epub",
      "Herbert, Frank - Beta.epub",
      "Herbert, Frank - Gamma.epub",
    ]);
    app.expectFilesThere();
    expect(app.isChecked()).toBe(true);
  });

  it("takes up books asked for while it looks a last time", async () => {
    const app = await setup();
    const lost = app.addBook("Lost");
    app.addEbook(lost, "Herbert, Frank/Lost.epub");
    rmSync(join(app.ebookDir, "Herbert, Frank/Lost.epub"));
    const later = app.addBook("Later");
    let looks = 0;
    turns.onAsk = (key) => {
      // Looked at twice by the run, and once more at its end.
      if (key !== lost || ++looks !== 3) return;
      app.addEbook(later, "old.epub");
      queueNameCheck(app, [later]);
    };
    storeFilePatterns(app.db, layoutOf("flat"));

    queueNameCheck(app);
    await nameCheckSettled(app.db);

    expect(app.rowPaths()).toContain("Herbert, Frank - Later.epub");
  });

  it("goes on when a folder goes away in the middle", async () => {
    const app = await setup();
    addLibrary(app);
    storeFilePatterns(app.db, layoutOf("series"));
    const away = `${app.audiobookDir}-away`;
    const asked = new Set<string>();
    turns.onAsk = (key) => {
      if (!key.startsWith("audiobook ")) return;
      // The second time is to move it: the folder goes after the first one did.
      const hasMoved = app
        .rowPaths()
        .some(
          (path) =>
            path.includes("Saga/01 - Delta") ||
            path.includes("Saga/01 - Epsilon"),
        );
      if (asked.has(key) && hasMoved && !existsSync(away)) {
        renameSync(app.audiobookDir, away);
      }
      asked.add(key);
    };

    await check(app);

    expect(nameCheckStatus(app.db)).toEqual({ moving: null, notMoved: 1 });
    expect(app.isChecked()).toBe(false);

    turns.onAsk = undefined;
    renameSync(away, app.audiobookDir);
    resumeNameCheck(app);
    await nameCheckSettled(app.db);

    expect(app.rowPaths()).toEqual(inSeriesLayout);
    app.expectFilesThere();
  });

  it("moves on the next save after a run that did not finish", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = await setup();
    addLibrary(app);
    app.db.$client.exec(
      "CREATE TRIGGER broken BEFORE INSERT ON meta WHEN new.key = 'files.names_checked' BEGIN SELECT RAISE(ABORT, 'broken'); END",
    );
    await check(app);
    expect(warn).toHaveBeenCalledOnce();
    app.db.$client.exec("DROP TRIGGER broken");

    updateFilePatterns(app, layoutOf("title"));
    await nameCheckSettled(app.db);

    expect(app.isChecked()).toBe(true);
    warn.mockRestore();
  });

  it.skipIf(process.getuid?.() === 0)(
    "logs a book it cannot look at once",
    async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const app = await setup();
      addLibrary(app);
      const folder = join(app.audiobookDir, "Herbert, Frank/Delta");
      addExtra(folder);
      chmodSync(folder, 0o000);
      storeFilePatterns(app.db, layoutOf("series"));

      try {
        await check(app);
      } finally {
        chmodSync(folder, 0o755);
      }

      expect(nameCheckStatus(app.db).notMoved).toBe(1);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    },
  );

  it("logs each file that is missing once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = await setup();
    const [a, , , d] = addLibrary(app) as [string, string, string, string];
    const ebook = join(app.ebookDir, "Herbert, Frank/Alpha.epub");
    const track = join(
      app.audiobookDir,
      "Herbert, Frank/Delta/02 - Part 2.mp3",
    );
    rmSync(ebook);
    rmSync(track);
    storeFilePatterns(app.db, layoutOf("series"));

    await check(app);

    expect(nameCheckStatus(app.db).notMoved).toBe(2);
    expect(warn.mock.calls.flat().sort()).toEqual(
      [
        `Files of book ${a} not moved: ${ebook} is missing`,
        `Files of book ${d} not moved: ${track} is missing`,
      ].sort(),
    );
    warn.mockRestore();
  });

  it("logs many files that are missing in one line", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = await setup();
    for (let n = 1; n <= 11; n++) {
      const title = `Part ${n}`;
      const id = app.addBook(title, { seriesName: "Saga", seriesPosition: n });
      app.addEbook(id, `Herbert, Frank/${title}.epub`);
    }
    rmSync(join(app.ebookDir, "Herbert, Frank"), { recursive: true });
    storeFilePatterns(app.db, layoutOf("series"));

    await check(app);

    expect(nameCheckStatus(app.db).notMoved).toBe(11);
    expect(warn.mock.calls).toEqual([
      [
        `11 e-books not moved, as files of theirs are missing in ${app.ebookDir}`,
      ],
    ]);
    warn.mockRestore();
  });

  it("leaves everything when the folder is not mounted", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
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
    warn.mockRestore();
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
    const ids = addLibrary(app);
    storeFilePatterns(app.db, layoutOf("series"));
    queueNameCheck(app);
    while (nameCheckStatus(app.db).moving?.total === 0) await setImmediate();

    const waiting = app.db
      .select()
      .from(bookFile)
      .all()
      .findLast((row) => !row.path.includes("Saga"))?.bookId;
    expect(ids).toContain(waiting);
    await removeBooks(app.db, app.paths, app.clock, [waiting as string]);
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

describe("an edit of a book whose files cannot be moved", () => {
  /** Lets no audiobook be moved until the returned function is called. */
  function breakMoves({ db }: App) {
    db.$client.exec(
      "CREATE TRIGGER broken BEFORE UPDATE ON audio_track BEGIN SELECT RAISE(ABORT, 'broken'); END",
    );
    return () => db.$client.exec("DROP TRIGGER broken");
  }

  /** A book whose audiobook is in its place, renamed while it cannot follow. */
  async function renamed(whileBroken: (app: App) => void = () => {}) {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = await setup();
    const id = app.addBook("Dune");
    app.addAudiobook(id, "Herbert, Frank/Dune.mp3");
    await check(app);
    whileBroken(app);
    const mend = breakMoves(app);

    const res = await app.request(`/api/v1/books/${id}`, {
      method: "PATCH",
      token: app.token,
      body: { title: "Dune Messiah" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      title: "Dune Messiah",
      files: [{ path: "Herbert, Frank/Dune.mp3", missing: false }],
    });
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain(`Files of book ${id} not moved`);
    warn.mockRestore();
    mend();
    return app;
  }

  it("is answered, and followed at the next start", async () => {
    const app = await renamed();
    expect(app.isChecked()).toBe(false);

    resumeNameCheck(app);
    await nameCheckSettled(app.db);

    expect(app.rowPaths()[0]).toBe("Herbert, Frank/Dune Messiah.mp3");
    app.expectFilesThere();
    expect(app.isChecked()).toBe(true);
  });

  it("is followed by the run that is under way", async () => {
    let release = () => Promise.resolve();
    const app = await renamed((app) => {
      const other = app.addBook("Emma");
      release = holdTurn(other);
      queueNameCheck(app, [other]);
    });

    await release();
    await nameCheckSettled(app.db);

    expect(app.rowPaths()[0]).toBe("Herbert, Frank/Dune Messiah.mp3");
    expect(app.isChecked()).toBe(true);
  });
});
