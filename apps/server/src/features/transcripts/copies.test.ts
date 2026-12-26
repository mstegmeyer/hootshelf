import {
  chmodSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import {
  defaultPatterns,
  type TranscriptLine,
  writeWebVtt,
} from "@hootshelf/core";
import { asc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { audioTrack, bookFile, user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { stopBeforeCommit } from "../../test/stop.ts";
import { importEntry, readStaged } from "../audiobooks/staged.ts";
import { storeAudiobook, syncAudiobook } from "../audiobooks/store.ts";
import { nameCheckSettled } from "../files/check-names.ts";
import { recordPending, recoverReplacements } from "../files/replacements.ts";
import { startCopies, stopCopies } from "./service.ts";

/** Runs before every rename; one that throws fails it. */
const disk = vi.hoisted(
  (): {
    rename?: (to: string) => void;
    written?: (path: string) => void;
  } => ({}),
);
vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...real,
    rename: async (from: string, to: string) => {
      disk.rename?.(to);
      await real.rename(from, to);
    },
    writeFile: async (path: string, data: string) => {
      await real.writeFile(path, data);
      disk.written?.(path);
    },
  };
});

type State = {
  createdAt: number;
  transcript: { lines: number; hasCopies: boolean } | null;
};

const line = (start: number, text = `at ${start}`): TranscriptLine => ({
  start,
  end: start + 400,
  text,
});
const vtt = (...lines: TranscriptLine[]) => writeWebVtt(lines);

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const at = (path: string) => join(app.audiobookDir, path);
  const inImport = (fixture: string, to: string) =>
    copyFixture(fixture, at(`_import/${to}`));

  const add = async (title: string, name: string) => {
    const { status, body } = await call("/books", "POST", {
      title,
      authors: ["Ada Author"],
      upload: await app.startUpload(token, { import: name }),
    });
    expect(status).toBe(201);
    return { bookId: body.id as string, fileId: body.files[0].id as string };
  };
  const addSingle = (title = "Dune", fixture = "book.m4b") => {
    inImport(fixture, `${title}.m4b`);
    return add(title, `${title}.m4b`);
  };
  const addTwo = (title = "Two Files") => {
    inImport("01 one.mp3", `${title}/01 one.mp3`);
    inImport("02 two.mp3", `${title}/02 two.mp3`);
    return add(title, title);
  };

  const url = (fileId: string) => `/files/${fileId}/transcript`;
  const state = async (fileId: string) =>
    (await call(url(fileId))).body as State;
  const put = async (fileId: string, ...lines: TranscriptLine[]) => {
    const res = await call(url(fileId), "PUT", {
      createdAt: (await state(fileId)).createdAt,
      files: [{ name: "book.vtt", text: vtt(...lines) }],
    });
    expect(res.status).toBe(200);
    return res.body as State;
  };
  const hasCopies = async (fileId: string) =>
    (await state(fileId)).transcript?.hasCopies;

  /** Every file and folder of the library, folders with a slash. */
  const tree = () =>
    readdirSync(app.audiobookDir, { recursive: true, withFileTypes: true })
      .map((entry) => {
        const path = relative(
          app.audiobookDir,
          join(entry.parentPath, entry.name),
        );
        return entry.isDirectory() ? `${path}/` : path;
      })
      .filter((path) => !/^_(import|uploads)\//.test(path))
      .sort();
  const read = (path: string) => readFileSync(at(path), "utf8");
  const rename = (bookId: string, title: string) =>
    call(`/books/${bookId}`, "PATCH", { title });
  const replace = async (bookId: string, fixture = "cover.m4b") => {
    inImport(fixture, "New.m4b");
    return call(`/books/${bookId}/files`, "POST", {
      upload: await app.startUpload(token, { import: "New.m4b" }),
      replace: true,
    });
  };

  return {
    ...app,
    token,
    call,
    at,
    inImport,
    add,
    addSingle,
    addTwo,
    url,
    state,
    put,
    hasCopies,
    tree,
    read,
    rename,
    replace,
  };
}

type App = Awaited<ReturnType<typeof setup>>;

const dune = ["Author, Ada/", "Author, Ada/Dune.m4b", "Author, Ada/Dune.vtt"];
const two = (folder = "Author, Ada/Two Files") => [
  "Author, Ada/",
  `${folder}/`,
  `${folder}/01 - One.mp3`,
  `${folder}/01 - One.vtt`,
  `${folder}/02 - Two.mp3`,
  `${folder}/02 - Two.vtt`,
];
const audioOnly = (paths: string[]) =>
  paths.filter((path) => !path.endsWith(".vtt"));

describe("transcript files beside the audio", () => {
  it("writes one beside a single file without giving it a folder", async () => {
    const { addSingle, put, tree, read } = await setup();
    const { fileId } = await addSingle();

    const stored = await put(fileId, line(500));

    expect(stored.transcript?.hasCopies).toBe(true);
    expect(tree()).toEqual(dune);
    expect(read("Author, Ada/Dune.vtt")).toBe(vtt(line(500)));
  });

  it("writes one beside each track, also one without lines", async () => {
    const { addTwo, put, tree, read, hasCopies } = await setup();
    const { fileId } = await addTwo();

    await put(fileId, line(500));

    expect(await hasCopies(fileId)).toBe(true);
    expect(tree()).toEqual(two());
    expect(read("Author, Ada/Two Files/01 - One.vtt")).toBe(vtt(line(500)));
    expect(read("Author, Ada/Two Files/02 - Two.vtt")).toBe(vtt());
  });

  it("writes no files for an unfinished transcript", async () => {
    const app = await setup();
    const { bookId, fileId } = await app.addTwo();
    const append = async (from: number, to: number) => {
      const res = await app.call(`${app.url(fileId)}/lines`, "POST", {
        createdAt: (await app.state(fileId)).createdAt,
        from,
        to,
        lines: [line(from)],
      });
      expect(res.status).toBe(200);
    };
    const tracks = (await app.call(app.url(fileId))).body.tracks as {
      duration: number;
    }[];
    const end = tracks.reduce((sum, track) => sum + track.duration, 0);
    const isAudioOnly = () =>
      expect(app.tree().filter((path) => path.endsWith(".vtt"))).toEqual([]);

    await append(0, 1000);
    isAudioOnly();
    await app.rename(bookId, "Emma");
    isAudioOnly();

    // Looked at after it, so its file says when the run below has seen both.
    const last = await app.addSingle();
    await app.put(last.fileId, line(500));
    rmSync(app.at("Author, Ada/Dune.vtt"));
    startCopies(app);
    await vi.waitFor(() =>
      expect(app.tree()).toContain("Author, Ada/Dune.vtt"),
    );
    await stopCopies(app.db);
    expect(app.tree().filter((path) => path.includes("Emma/"))).toEqual(
      audioOnly(two("Author, Ada/Emma")).filter((path) =>
        path.includes("Emma/"),
      ),
    );

    await append(1000, end);
    expect(await app.hasCopies(fileId)).toBe(true);
    expect(app.tree()).toEqual(expect.arrayContaining(two("Author, Ada/Emma")));
  });

  it("writes the new text and removes the files with the transcript", async () => {
    const { addSingle, put, tree, read, call, url } = await setup();
    const { fileId } = await addSingle();
    await put(fileId, line(500));

    await put(fileId, line(900));
    expect(read("Author, Ada/Dune.vtt")).toBe(vtt(line(900)));

    expect((await call(url(fileId), "DELETE")).status).toBe(204);
    expect(tree()).toEqual(audioOnly(dune));
  });

  it("keeps each beside its audio through a new title and pattern", async () => {
    const app = await setup();
    const single = await app.addSingle();
    const tracks = await app.addTwo();
    await app.put(single.fileId, line(500));
    await app.put(tracks.fileId, line(500));

    await app.rename(single.bookId, "Dune Messiah");
    await app.rename(tracks.bookId, "Three Files");
    expect(app.tree()).toEqual(
      [
        "Author, Ada/Dune Messiah.m4b",
        "Author, Ada/Dune Messiah.vtt",
        ...two("Author, Ada/Three Files"),
      ].sort(),
    );

    const saved = await app.call("/file-patterns", "PUT", {
      ...defaultPatterns,
      audiobook: "{title}/{title}",
      tracks: "{title}/{track} {track_title}",
    });
    expect(saved.status).toBe(200);
    await nameCheckSettled(app.db);
    expect(app.tree()).toEqual([
      "Dune Messiah/",
      "Dune Messiah/Dune Messiah.m4b",
      "Dune Messiah/Dune Messiah.vtt",
      "Three Files/",
      "Three Files/01 One.mp3",
      "Three Files/01 One.vtt",
      "Three Files/02 Two.mp3",
      "Three Files/02 Two.vtt",
    ]);
    expect(await app.hasCopies(single.fileId)).toBe(true);
    expect(await app.hasCopies(tracks.fileId)).toBe(true);
  });

  it("keeps no folder for a single file and its own copy", async () => {
    const app = await setup();
    app.inImport("book.m4b", "Dune/Dune.m4b");
    app.inImport("01 one.mp3", "Dune/notes.txt");
    const { bookId, fileId } = await app.add("Dune", "Dune");
    await app.put(fileId, line(500));
    rmSync(app.at("Author, Ada/Dune/notes.txt"));

    await app.rename(bookId, "Dune");

    expect(app.tree()).toEqual(dune);
  });

  it("records a file before it gets its name, and forgets it when it does not", async () => {
    const { db, addSingle, put, tree } = await setup();
    const { fileId } = await addSingle();
    const hash = () =>
      db.select({ hash: audioTrack.transcriptSha256 }).from(audioTrack).get()
        ?.hash;
    let atRename: string | null | undefined;
    disk.rename = (to) => {
      if (!to.endsWith(".vtt")) return;
      atRename = hash();
      throw new Error("No space");
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const stored = await put(fileId, line(500)).finally(() => {
      disk.rename = undefined;
      warn.mockRestore();
    });

    expect(atRename).toEqual(expect.any(String));
    expect(hash()).toBeNull();
    expect(stored.transcript?.hasCopies).toBe(false);
    expect(tree()).toEqual(audioOnly(dune));
  });

  it("leaves a file that comes in while its own is being written", async () => {
    const { db, addSingle, put, tree, read, at } = await setup();
    const { fileId } = await addSingle();
    disk.written = (path) => {
      if (path.includes(".moving-")) {
        writeFileSync(at("Author, Ada/Dune.vtt"), "foreign");
      }
    };

    const stored = await put(fileId, line(500)).finally(() => {
      disk.written = undefined;
    });

    expect(read("Author, Ada/Dune.vtt")).toBe("foreign");
    expect(stored.transcript?.hasCopies).toBe(false);
    expect(tree()).toEqual(dune);
    expect(
      db.select({ hash: audioTrack.transcriptSha256 }).from(audioTrack).get(),
    ).toEqual({ hash: null });
  });

  // Each commit waits for the disk and blocks the server meanwhile.
  it("commits no more often for more tracks", async () => {
    const app = await setup();
    const mp3 = readFileSync(
      join(import.meta.dirname, "../audiobooks/fixtures/01 one.mp3"),
    );
    const commits = async (title: string, count: number) => {
      mkdirSync(app.at(`_import/${title}`), { recursive: true });
      for (let n = 1; n <= count; n++) {
        const bytes = Buffer.concat([mp3, Buffer.from(`${title} ${n}`)]);
        writeFileSync(app.at(`_import/${title}/0${n}.mp3`), bytes);
      }
      const { bookId, fileId } = await app.add(title, title);
      await app.put(fileId, line(500));
      // What is written outside a transaction commits by itself.
      const update = vi.spyOn(app.db, "update");
      const transaction = vi.spyOn(app.db, "transaction");
      await app.put(fileId, line(900));
      await app.rename(bookId, `${title} again`);
      expect(await app.hasCopies(fileId)).toBe(true);
      const total = update.mock.calls.length + transaction.mock.calls.length;
      update.mockRestore();
      transaction.mockRestore();
      return total;
    };

    expect(await commits("Long", 8)).toBe(await commits("Short", 2));
  });

  it("writes one file after a title change when the recorded one is missing", async () => {
    const { addSingle, put, rename, tree, at } = await setup();
    const { bookId, fileId } = await addSingle();
    await put(fileId, line(500));
    rmSync(at("Author, Ada/Dune.vtt"));

    await rename(bookId, "Emma");

    expect(tree()).toEqual([
      "Author, Ada/",
      "Author, Ada/Emma.m4b",
      "Author, Ada/Emma.vtt",
    ]);
  });

  it("leaves the files of an audiobook that stays untouched", async () => {
    const { addSingle, put, rename, at } = await setup();
    const { bookId, fileId } = await addSingle();
    await put(fileId, line(500));
    utimesSync(at("Author, Ada/Dune.vtt"), 1000, 1000);

    await rename(bookId, "Dune");

    expect(statSync(at("Author, Ada/Dune.vtt")).mtimeMs).toBe(1_000_000);
  });

  it("writes nothing while a stopped change is not undone", async () => {
    const { db, addSingle, put, tree } = await setup();
    const { fileId } = await addSingle();
    recordPending(db, {
      root: "audiobook",
      fileId,
      target: null,
      aside: null,
      moves: [{ from: "_import/Dune.m4b", to: "Author, Ada/Dune.m4b" }],
    });

    const stored = await put(fileId, line(500));

    expect(stored.transcript?.hasCopies).toBe(false);
    expect(tree()).toEqual(audioOnly(dune));
  });

  it("leaves none of a replaced audiobook", async () => {
    const { addSingle, put, replace, tree } = await setup();
    const { bookId, fileId } = await addSingle();
    await put(fileId, line(500));

    expect((await replace(bookId)).status).toBe(201);

    expect(tree()).toEqual(audioOnly(dune));
  });

  it("writes them again when the replacement is refused", async () => {
    const app = await setup();
    const { bookId, fileId } = await app.addSingle();
    await app.put(fileId, line(500));
    app.inImport("cover.m4b", "New.m4b");
    const staged = await readStaged(
      app.db,
      await importEntry(app.paths, "New.m4b"),
    );
    await app.addSingle("Other", "cover.m4b");
    const userId = app.db.select({ id: user.id }).from(user).get()?.id ?? "";

    await expect(
      storeAudiobook(
        app.db,
        app.paths,
        app.clock,
        userId,
        bookId,
        staged,
        true,
      ),
    ).rejects.toThrow("already in the library");

    expect(app.tree()).toContain("Author, Ada/Dune.vtt");
    expect(await app.hasCopies(fileId)).toBe(true);
  });

  it.each([
    [
      "the audiobook",
      (app: App, _: string, fileId: string) =>
        app.call(`/files/${fileId}`, "DELETE"),
    ],
    [
      "the book",
      (app: App, bookId: string) =>
        app.call("/books/remove", "POST", { bookIds: [bookId] }),
    ],
  ])("leaves nothing when %s is removed", async (_, remove) => {
    const app = await setup();
    const tracks = await app.addTwo();
    const single = await app.addSingle();
    const kept = await app.addSingle("Emma", "cover.m4b");
    await app.put(tracks.fileId, line(500));
    await app.put(single.fileId, line(500));
    await app.put(kept.fileId, line(500));

    expect((await remove(app, tracks.bookId, tracks.fileId)).status).toBe(200);
    expect((await remove(app, single.bookId, single.fileId)).status).toBe(200);

    expect(app.tree()).toEqual([
      "Author, Ada/",
      "Author, Ada/Emma.m4b",
      "Author, Ada/Emma.vtt",
    ]);
  });

  it("never touches a file of somebody else", async () => {
    const { addSingle, put, rename, call, url, at, read, hasCopies } =
      await setup();
    const { bookId, fileId } = await addSingle();
    writeFileSync(at("Author, Ada/Dune.vtt"), "WEBVTT\n\nforeign\n");
    const isUnchanged = () =>
      expect(read("Author, Ada/Dune.vtt")).toBe("WEBVTT\n\nforeign\n");

    await put(fileId, line(500));
    expect(await hasCopies(fileId)).toBe(false);
    isUnchanged();
    await rename(bookId, "Emma");
    isUnchanged();
    expect(read("Author, Ada/Emma.vtt")).toBe(vtt(line(500)));
    await call(url(fileId), "DELETE");
    isUnchanged();
  });

  it.each([
    ["rename", (app: App, bookId: string) => app.rename(bookId, "Emma")],
    ["replacement", (app: App, bookId: string) => app.replace(bookId)],
    [
      "removing the transcript",
      (app: App, _: string, fileId: string) =>
        app.call(app.url(fileId), "DELETE"),
    ],
  ])(
    "keeps a file edited by hand through a %s of a single file",
    async (_, act) => {
      const app = await setup();
      const { bookId, fileId } = await app.addSingle();
      await app.put(fileId, line(500));
      writeFileSync(app.at("Author, Ada/Dune.vtt"), "edited");

      expect((await act(app, bookId, fileId)).status).toBeLessThan(300);

      expect(app.read("Author, Ada/Dune.vtt")).toBe("edited");
    },
  );

  it("moves a file edited by hand along with a folder of tracks", async () => {
    const app = await setup();
    const { bookId, fileId } = await app.addTwo();
    await app.put(fileId, line(500));
    writeFileSync(app.at("Author, Ada/Two Files/01 - One.vtt"), "edited");

    expect((await app.rename(bookId, "Emma")).status).toBe(200);

    expect(app.tree()).toEqual(two("Author, Ada/Emma"));
    expect(app.read("Author, Ada/Emma/01 - One.vtt")).toBe("edited");
    expect(await app.hasCopies(fileId)).toBe(false);

    expect((await app.call(app.url(fileId), "DELETE")).status).toBe(204);
    expect(app.read("Author, Ada/Emma/01 - One.vtt")).toBe("edited");
    expect((await app.replace(bookId)).status).toBe(201);
  });

  it.skipIf(process.getuid?.() === 0)(
    "saves the transcript when the folder cannot be written",
    async () => {
      const app = await setup();
      const { fileId } = await app.addSingle();
      const folder = app.at("Author, Ada");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      chmodSync(folder, 0o555);
      try {
        const stored = await app.put(fileId, line(500));
        expect(stored.transcript).toMatchObject({
          lines: 1,
          hasCopies: false,
        });
        expect(app.tree()).toEqual(audioOnly(dune));
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        chmodSync(folder, 0o755);
        warn.mockRestore();
      }

      startCopies(app);
      await vi.waitFor(() => expect(app.tree()).toEqual(dune));
      await stopCopies(app.db);
      expect(await app.hasCopies(fileId)).toBe(true);
    },
  );

  const forgetCopies = (app: App) =>
    app.db.update(audioTrack).set({ transcriptSha256: null }).run();
  const hashes = (app: App, fileId: string) =>
    app.db
      .select({ hash: audioTrack.transcriptSha256 })
      .from(audioTrack)
      .where(eq(audioTrack.fileId, fileId))
      .orderBy(asc(audioTrack.position))
      .all()
      .map(({ hash }) => hash);

  it("writes what is missing at the start, but not without audio", async () => {
    const app = await setup();
    const gone = await app.addSingle("Gone", "cover.m4b");
    const tracks = await app.addTwo();
    const single = await app.addSingle();
    for (const { fileId } of [gone, tracks, single]) {
      await app.put(fileId, line(500));
    }
    rmSync(app.at("Author, Ada/Gone.vtt"));
    renameSync(app.at("Author, Ada/Gone.m4b"), app.at("_import/Gone.m4b"));
    forgetCopies(app);
    rmSync(app.at("Author, Ada/Dune.vtt"));

    startCopies(app);
    await vi.waitFor(async () => {
      expect(await app.hasCopies(single.fileId)).toBe(true);
    });
    await stopCopies(app.db);

    // The one found with the same text is Hootshelf's again.
    expect(await app.hasCopies(tracks.fileId)).toBe(true);
    expect(app.tree()).toEqual([...dune, ...two().slice(1)].sort());
    expect(hashes(app, gone.fileId)).toEqual([null]);
  });

  it("touches no other's file after a database from before a rename", async () => {
    const app = await setup();
    const dunes = await app.addSingle();
    const other = await app.addSingle("Other", "cover.m4b");
    await app.put(dunes.fileId, line(500, "of Dune"));
    await app.put(other.fileId, line(500, "of Other"));
    // Looked at last, so its file says when the run below has seen all.
    const last = await app.addTwo();
    await app.put(last.fileId, line(500));
    const tracks = app.db.select().from(audioTrack).all();
    const files = app.db.select().from(bookFile).all();
    await app.rename(dunes.bookId, "Emma");
    await app.rename(other.bookId, "Dune");
    // The rows of before, with the files of today.
    for (const { id, path, transcriptSha256 } of tracks) {
      app.db
        .update(audioTrack)
        .set({ path, transcriptSha256 })
        .where(eq(audioTrack.id, id))
        .run();
    }
    // Out of the way first, as each path belongs to one row.
    for (const { id } of files) {
      app.db
        .update(bookFile)
        .set({ path: id })
        .where(eq(bookFile.id, id))
        .run();
    }
    for (const { id, path } of files) {
      app.db.update(bookFile).set({ path }).where(eq(bookFile.id, id)).run();
    }
    const others = app.read("Author, Ada/Dune.vtt");
    const isUntouched = () =>
      expect(app.read("Author, Ada/Dune.vtt")).toBe(others);

    const marker = "Author, Ada/Two Files/01 - One.vtt";
    rmSync(app.at(marker));
    startCopies(app);
    await vi.waitFor(() => expect(app.tree()).toContain(marker));
    await stopCopies(app.db);
    isUntouched();
    await app.put(dunes.fileId, line(900, "new of Dune"));
    isUntouched();
    await app.call(app.url(dunes.fileId), "DELETE");
    isUntouched();
    await app.call(`/files/${dunes.fileId}`, "DELETE");
    isUntouched();
  });

  it.each(["with", "without"])(
    "brings every file back after a stopped rename, %s their records",
    async (records) => {
      const app = await setup();
      const { bookId, fileId } = await app.addTwo();
      await app.put(fileId, line(500));
      app.db.$client.prepare("update book set title = 'Emma'").run();

      const stop = stopBeforeCommit(app.db, [app.audiobookDir]);
      await expect(syncAudiobook(app.db, app.paths, bookId)).rejects.toThrow(
        "Stopped",
      );
      stop.restore();
      if (records === "without") forgetCopies(app);
      expect(app.tree()).not.toContain("Author, Ada/Two Files/01 - One.vtt");

      vi.spyOn(console, "log").mockImplementation(() => {});
      await recoverReplacements(app.db, app.paths);
      startCopies(app);
      await vi.waitFor(() => expect(app.tree()).toEqual(two()));
      await stopCopies(app.db);
      expect(await app.hasCopies(fileId)).toBe(true);
    },
  );

  it("brings every file back after a stopped replacement", async () => {
    const app = await setup();
    const { bookId, fileId } = await app.addTwo();
    await app.put(fileId, line(500));

    const stop = stopBeforeCommit(app.db, [app.audiobookDir]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await app.replace(bookId)).status).toBe(500);
    stop.restore();

    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);
    startCopies(app);
    await vi.waitFor(() => expect(app.tree()).toEqual(two()));
    await stopCopies(app.db);
    expect(await app.hasCopies(fileId)).toBe(true);
  });
});
