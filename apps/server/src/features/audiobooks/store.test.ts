import { createHash } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  defaultPatterns,
  type FilePatterns,
  patternLayouts,
} from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setMeta } from "../../db/meta.ts";
import {
  audioChapter,
  audioTrack,
  book,
  bookFile,
  user,
} from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { buildPdf } from "../../test/epub.ts";
import { stopBeforeCommit, stopHere } from "../../test/stop.ts";
import { storeFilePatterns } from "../file-patterns/service.ts";
import { movePath } from "../files/move.ts";
import {
  clearPending,
  type PendingReplace,
  pendingEntries,
  recordPending,
  recoverReplacements,
} from "../files/replacements.ts";
import { syncFiles } from "../files/service.ts";
import { saveTranscript } from "../transcripts/store.ts";
import { createUpload, openUpload } from "../uploads/service.ts";
import { importEntry, readStaged, type Staged } from "./staged.ts";
import { storeAudiobook, syncAudiobook } from "./store.ts";

/** Called before every change of files or folders; one that throws fails it. */
const disk = vi.hoisted(
  (): {
    before?: (operation: string, ...paths: string[]) => unknown;
  } => ({}),
);
vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  const watched =
    <A extends unknown[]>(
      name: string,
      run: (...args: A) => Promise<unknown>,
    ) =>
    async (...args: A) => {
      const paths = args.filter((arg) => typeof arg === "string");
      await disk.before?.(name, ...paths);
      return run(...args);
    };
  return {
    ...real,
    cp: watched("cp", real.cp),
    mkdir: watched("mkdir", real.mkdir),
    rename: watched("rename", real.rename),
    rm: watched("rm", real.rm),
  };
});
afterEach(() => {
  disk.before = undefined;
});

type File = {
  id: string;
  format: string;
  url: string | null;
  path: string;
  missing: boolean;
  duration: number | null;
  tracks: number | null;
  createdAt: number;
};
type Book = {
  id: string;
  title: string;
  duration: number | null;
  audiobook: boolean;
  files: File[];
  error?: { code: string; bookId?: string };
};

async function setup(app = createTestApp()) {
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    const text = await res.text();
    return {
      status: res.status,
      body: (text ? JSON.parse(text) : null) as Book & {
        items: { id: string; audiobook: boolean; ebook: boolean }[];
        error: { code: string; bookId?: string };
      },
    };
  };
  /** An upload of the import entry `name`. */
  const imported = (name: string) => app.startUpload(token, { import: name });
  const inImport = (fixture: string, to: string) =>
    copyFixture(fixture, join(app.audiobookDir, "_import", to));
  const twoFiles = (name = "Two Files") => {
    inImport("01 one.mp3", `${name}/01 one.mp3`);
    inImport("02 two.mp3", `${name}/02 two.mp3`);
    inImport("02 two.mp3", `${name}/notes.txt`);
  };
  const addTwoFiles = async (name = "Two Files") => {
    twoFiles(name);
    return call("/books", "POST", {
      title: name,
      authors: ["Ada Author"],
      upload: await imported(name),
    });
  };
  const audioPath = (...parts: string[]) => join(app.audiobookDir, ...parts);
  return {
    ...app,
    token,
    call,
    imported,
    inImport,
    twoFiles,
    addTwoFiles,
    audioPath,
  };
}

describe("adding an audiobook", () => {
  it("adds an audiobook from the import folder as a new book", async () => {
    const { call, addTwoFiles, audioPath } = await setup();
    const { status, body } = await addTwoFiles();
    expect(status).toBe(201);
    expect(body.files.map((f: { format: string }) => f.format)).toContain(
      "audio",
    );
    const staged = await call("/uploads/import");
    expect(staged.body.items).toEqual([]);
    expect(body.files).toHaveLength(1);
    expect(body.files[0]).toMatchObject({
      format: "audio",
      path: "Author, Ada/Two Files",
      tracks: 2,
      missing: false,
    });
    expect(body.duration).toBeGreaterThan(5000);
    expect(body.files[0]?.duration).toBe(body.duration);
    expect(existsSync(audioPath("Author, Ada/Two Files/01 - One.mp3"))).toBe(
      true,
    );
    expect(existsSync(audioPath("Author, Ada/Two Files/02 - Two.mp3"))).toBe(
      true,
    );
    expect(existsSync(audioPath("Author, Ada/Two Files/notes.txt"))).toBe(true);
    expect(existsSync(audioPath("_import/Two Files"))).toBe(false);

    const list = await call("/books");
    expect(list.body.items[0]).toMatchObject({ audiobook: true, ebook: false });
  });

  it("stores the tracks and chapters in order", async () => {
    const { db, addTwoFiles } = await setup();
    const { body } = await addTwoFiles();
    const fileId = body.files[0]?.id ?? "";
    const tracks = db
      .select()
      .from(audioTrack)
      .where(eq(audioTrack.fileId, fileId))
      .orderBy(audioTrack.position)
      .all();
    expect(tracks.map((t) => [t.position, t.path, t.title])).toEqual([
      [0, "Author, Ada/Two Files/01 - One.mp3", "One"],
      [1, "Author, Ada/Two Files/02 - Two.mp3", "Two"],
    ]);
    const chapters = db
      .select()
      .from(audioChapter)
      .where(eq(audioChapter.fileId, fileId))
      .orderBy(audioChapter.position)
      .all();
    expect(chapters.map((c) => c.title)).toEqual(["One", "Two"]);
    expect(chapters[1]?.start).toBe(tracks[0]?.duration);
  });

  it("stores a single file in the author's folder", async () => {
    const { call, inImport, audioPath, imported } = await setup();
    inImport("book.m4b", "Spike Book.m4b");
    const { body } = await call("/books", "POST", {
      title: "Spike Book",
      authors: ["Ada Author"],
      upload: await imported("Spike Book.m4b"),
    });
    expect(body.files[0]).toMatchObject({
      path: "Author, Ada/Spike Book.m4b",
      missing: false,
    });
    expect(readdirSync(audioPath("Author, Ada"))).toEqual(["Spike Book.m4b"]);
    expect(existsSync(audioPath("_import/Spike Book.m4b"))).toBe(false);
  });

  it("names a matching book in matches, attaches to it and asks before replacing", async () => {
    const { call, inImport, twoFiles, audioPath, imported } = await setup();
    const typed = await call("/books", "POST", {
      title: "Two Files",
      authors: ["Ada Author"],
      duration: 999,
      wantToRead: true,
    });
    twoFiles();
    const firstUpload = await imported("Two Files");
    const inspected = (await call(`/uploads/${firstUpload}`))
      .body as unknown as {
      contents: { candidate: { matches: unknown[] } };
    };
    expect(inspected.contents.candidate.matches).toMatchObject([
      {
        book: { id: typed.body.id, title: "Two Files" },
        reason: "title_author",
        files: [],
        reading: { status: "want" },
      },
    ]);

    const attached = await call(`/books/${typed.body.id}/files`, "POST", {
      upload: firstUpload,
    });
    expect(attached.status).toBe(201);
    expect(attached.body.duration).not.toBe(999);
    const first = attached.body.files[0];

    inImport("book.m4b", "Spike Book.m4b");
    const secondUpload = await imported("Spike Book.m4b");
    const refused = await call(`/books/${typed.body.id}/files`, "POST", {
      upload: secondUpload,
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("format_exists");

    const replaced = await call(`/books/${typed.body.id}/files`, "POST", {
      upload: secondUpload,
      replace: true,
    });
    expect(replaced.status).toBe(201);
    expect(replaced.body.files).toHaveLength(1);
    expect(replaced.body.files[0]).toMatchObject({ id: first?.id, tracks: 1 });
    expect(replaced.body.duration).toBeGreaterThanOrEqual(6030);
    expect(replaced.body.files[0]?.path).toBe("Author, Ada/Two Files.m4b");
    expect(readdirSync(audioPath("Author, Ada"))).toEqual(["Two Files.m4b"]);
  });

  describe("with a transcript", () => {
    async function transcribed() {
      const app = await setup();
      const { id, files } = (await app.addTwoFiles()).body;
      const fileId = files[0]?.id ?? "";
      app.db.transaction((tx) =>
        saveTranscript(tx, {
          fileId,
          createdAt: 1,
          lines: [{ start: 0, end: 900, text: "lag tiefer" }],
        }),
      );
      const counts = () =>
        ["transcript", "transcript_line", "transcript_index"].map((table) =>
          app.db.$client.prepare(`select count(*) from ${table}`).pluck().get(),
        );
      return { ...app, id, fileId, counts };
    }

    it("removes the transcript with the old audio", async () => {
      const { call, inImport, imported, id, counts } = await transcribed();
      inImport("book.m4b", "Spike Book.m4b");
      const replaced = await call(`/books/${id}/files`, "POST", {
        upload: await imported("Spike Book.m4b"),
        replace: true,
      });
      expect(replaced.status).toBe(201);
      expect(counts()).toEqual([0, 0, 0]);
    });

    it("removes the transcript with the audiobook", async () => {
      const { call, fileId, counts } = await transcribed();
      expect((await call(`/files/${fileId}`, "DELETE")).status).toBe(200);
      expect(counts()).toEqual([0, 0, 0]);
    });
  });

  it("keeps the new audiobook from a removal confirmed for the old one", async () => {
    const { call, addTwoFiles, inImport, imported, audioPath } = await setup();
    const { id, files } = (await addTwoFiles()).body;
    inImport("book.m4b", "Spike Book.m4b");
    const replaced = await call(`/books/${id}/files`, "POST", {
      upload: await imported("Spike Book.m4b"),
      replace: true,
    });

    const removed = await call("/books/remove", "POST", {
      bookIds: [id],
      only: { copyIds: [], files },
    });
    expect(removed.body).toEqual({ removed: 0, kept: [id], inLibrary: [id] });
    const deleted = await call(
      `/files/${files[0]?.id}?createdAt=${files[0]?.createdAt}`,
      "DELETE",
    );
    expect(deleted.body).toEqual({
      removed: false,
      bookKept: true,
      bookInLibrary: true,
    });
    expect(replaced.body.files[0]?.path).toBe("Author, Ada/Two Files.m4b");
    expect(existsSync(audioPath("Author, Ada/Two Files.m4b"))).toBe(true);
  });

  it("removes a missing audiobook only while none of its tracks is on the disk", async () => {
    const { call, addTwoFiles, audioPath } = await setup();
    const { files } = (await addTwoFiles()).body;
    const folder = audioPath(files[0]?.path ?? "");
    const [first, second] = readdirSync(folder)
      .filter((name) => name.endsWith(".mp3"))
      .map((name) => join(folder, name));
    const remove = async () =>
      (await call(`/files/${files[0]?.id}?missing=true`, "DELETE")).body;

    rmSync(first ?? "");
    expect(await remove()).toMatchObject({ removed: false, bookKept: true });
    expect(existsSync(second ?? "")).toBe(true);

    rmSync(second ?? "");
    expect(await remove()).toMatchObject({ removed: true, bookKept: false });
  });

  it("keeps the entry of a missing audiobook while the folder is away", async () => {
    const { call, addTwoFiles, inImport, imported, audiobookDir } =
      await setup();
    const { id, files } = (await addTwoFiles()).body;
    inImport("book.m4b", "Spike Book.m4b");
    const other = await call("/books", "POST", {
      title: "Spike Book",
      authors: ["Ada Author"],
      upload: await imported("Spike Book.m4b"),
    });
    const remove = () => call(`/files/${files[0]?.id}?missing=true`, "DELETE");

    renameSync(audiobookDir, `${audiobookDir}.away`);
    mkdirSync(join(audiobookDir, "_uploads"), { recursive: true });
    const refused = await remove();
    expect(refused.status).toBe(503);
    expect(refused.body.error.code).toBe("folder_unavailable");
    expect((await call(`/books/${id}`)).body.files).toHaveLength(1);

    await call(`/files/${other.body.files[0]?.id}`, "DELETE");
    expect((await remove()).body).toMatchObject({ removed: true });
  });

  it("refuses a track that is already in the library", async () => {
    const { call, addTwoFiles, twoFiles, audioPath, imported } = await setup();
    const first = await addTwoFiles();
    twoFiles("Again");
    const { status, body } = await call("/books", "POST", {
      title: "Again",
      authors: ["Someone Else"],
      upload: await imported("Again"),
    });
    expect(status).toBe(409);
    expect(body.error).toMatchObject({
      code: "duplicate_file",
      bookId: first.body.id,
    });
    expect(existsSync(audioPath("_import/Again/01 one.mp3"))).toBe(true);
    const list = await call("/books");
    expect(list.body.items).toHaveLength(1);
  });

  it("keeps the audiobook when replacing it fails", async () => {
    const {
      db,
      paths,
      clock,
      call,
      addTwoFiles,
      twoFiles,
      inImport,
      imported,
    } = await setup();
    twoFiles("Second");
    const second = await readStaged(db, await importEntry(paths, "Second"));
    await addTwoFiles("First");
    inImport("book.m4b", "Spike Book.m4b");
    const spike = await call("/books", "POST", {
      title: "Spike Book",
      authors: ["Someone Else"],
      upload: await imported("Spike Book.m4b"),
    });
    const userId = db.select({ id: user.id }).from(user).get()?.id ?? "";
    await expect(
      storeAudiobook(db, paths, clock, userId, spike.body.id, second, true),
    ).rejects.toMatchObject({ status: 409, code: "duplicate_file" });

    const after = await call(`/books/${spike.body.id}`);
    expect(after.body.files[0]).toMatchObject({
      path: spike.body.files[0]?.path,
      missing: false,
    });
  });

  it("puts the folder back when storing fails", async () => {
    const { db, paths, clock, call, addTwoFiles, twoFiles, audioPath } =
      await setup();
    twoFiles("Second");
    const second = await readStaged(db, await importEntry(paths, "Second"));
    await addTwoFiles("First");
    const other = await call("/books", "POST", {
      title: "Other",
      wantToRead: true,
    });
    const userId = db.select({ id: user.id }).from(user).get()?.id ?? "";
    await expect(
      storeAudiobook(db, paths, clock, userId, other.body.id, second),
    ).rejects.toMatchObject({ status: 409, code: "duplicate_file" });
    expect(existsSync(audioPath("_import/Second/01 one.mp3"))).toBe(true);
    expect(existsSync(audioPath("Unknown author"))).toBe(false);
    expect(
      db
        .select()
        .from(bookFile)
        .where(eq(bookFile.bookId, other.body.id))
        .all(),
    ).toEqual([]);
  });

  it("leaves the book without a length when no track has one", async () => {
    const { call, imported, audioPath } = await setup();
    // An ID3 tag and nothing else: an MP3 without a frame to measure.
    const folder = audioPath("_import", "Silent");
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, "01 silent.mp3"),
      Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]),
    );
    const { status, body } = await call("/books", "POST", {
      title: "Silent",
      upload: await imported("Silent"),
    });
    expect(status).toBe(201);
    expect(body.files.map((f: { format: string }) => f.format)).toContain(
      "audio",
    );
    expect(body.duration).toBeNull();
  });

  describe("with listening time logged", () => {
    const logTime = async (
      call: Awaited<ReturnType<typeof setup>>["call"],
      bookId: string,
      time: number,
    ) => {
      await call(`/reading/books/${bookId}`, "PUT", {
        status: "reading",
        date: "2026-11-01",
      });
      const res = await call(`/reading/books/${bookId}/progress`, "POST", {
        date: "2026-11-02",
        time,
      });
      expect(res.status).toBe(200);
    };
    const snapshot = (app: Awaited<ReturnType<typeof setup>>) => ({
      files: app.db.select().from(bookFile).all(),
      tracks: app.db.select().from(audioTrack).all(),
    });

    it("refuses attaching an audiobook shorter than the logged time", async () => {
      const app = await setup();
      const { call, twoFiles, imported, audioPath } = app;
      const typed = await call("/books", "POST", {
        title: "Two Files",
        authors: ["Ada Author"],
        duration: 100_000_000,
        wantToRead: true,
      });
      await logTime(call, typed.body.id, 50_000_000);
      twoFiles();
      const upload = await imported("Two Files");
      const before = snapshot(app);
      const refused = await call(`/books/${typed.body.id}/files`, "POST", {
        upload,
      });
      expect(refused.status).toBe(400);
      expect(refused.body.error.code).toBe("beyond_end");
      expect(snapshot(app)).toEqual(before);
      expect(existsSync(audioPath("_import/Two Files/01 one.mp3"))).toBe(true);
      expect(existsSync(audioPath("Author, Ada"))).toBe(false);
      expect((await call(`/books/${typed.body.id}`)).body.duration).toBe(
        100_000_000,
      );
    });

    it("refuses replacing with a shorter audiobook and keeps the current one", async () => {
      const app = await setup();
      const { call, inImport, twoFiles, imported, audioPath } = app;
      inImport("book.m4b", "Spike Book.m4b");
      const added = await call("/books", "POST", {
        title: "Two Files",
        authors: ["Ada Author"],
        upload: await imported("Spike Book.m4b"),
      });
      const length = added.body.duration ?? 0;
      await logTime(call, added.body.id, length);
      twoFiles();
      const upload = await imported("Two Files");
      const before = snapshot(app);
      const refused = await call(`/books/${added.body.id}/files`, "POST", {
        upload,
        replace: true,
      });
      expect(refused.status).toBe(400);
      expect(refused.body.error.code).toBe("beyond_end");
      expect(snapshot(app)).toEqual(before);
      expect(added.body.files[0]?.path).toBe("Author, Ada/Two Files.m4b");
      expect(existsSync(audioPath("Author, Ada/Two Files.m4b"))).toBe(true);
      expect(existsSync(audioPath("_import/Two Files/01 one.mp3"))).toBe(true);
      expect((await call(`/books/${added.body.id}`)).body.duration).toBe(
        length,
      );
    });

    it.each([
      ["as long as", 0],
      ["longer than", 1000],
    ])("accepts an audiobook %s the logged time", async (_, below) => {
      const app = await setup();
      const { call, addTwoFiles, inImport, imported, audioPath } = app;
      const added = await addTwoFiles();
      const length = added.body.duration ?? 0;
      await logTime(call, added.body.id, length - below);
      // The same tracks with another last byte: the same length, new files.
      for (const [fixture, name] of [
        ["01 one.mp3", "01 one.mp3"],
        ["02 two.mp3", "02 two.mp3"],
      ] as const) {
        const changed = audioPath("_import/Again", name);
        inImport(fixture, `Again/${name}`);
        const bytes = readFileSync(changed);
        bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
        writeFileSync(changed, bytes);
      }
      const replaced = await call(`/books/${added.body.id}/files`, "POST", {
        upload: await imported("Again"),
        replace: true,
      });
      expect(replaced.status).toBe(201);
      expect(replaced.body.duration).toBe(length);
    });

    it("treats an audiobook without a readable length as no length", async () => {
      const app = await setup();
      const { call, imported, audioPath } = app;
      const typed = await call("/books", "POST", {
        title: "Silent",
        wantToRead: true,
        duration: 10_000,
      });
      const folder = audioPath("_import", "Silent");
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        join(folder, "01 silent.mp3"),
        Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]),
      );
      await logTime(call, typed.body.id, 5_000);
      const refused = await call(`/books/${typed.body.id}/files`, "POST", {
        upload: await imported("Silent"),
      });
      expect(refused.status).toBe(400);
      expect(refused.body.error.code).toBe("beyond_end");
    });
  });

  it("does not take the top-level names _import and _uploads", async () => {
    const { call, twoFiles, imported } = await setup();
    twoFiles();
    const created = await call("/books", "POST", {
      title: "Two Files",
      authors: ["_import"],
      wantToRead: true,
    });
    await call(`/books/${created.body.id}`, "PATCH", { sortAs: "_import" });
    const { body } = await call(`/books/${created.body.id}/files`, "POST", {
      upload: await imported("Two Files"),
    });
    expect(body.files[0]?.path).toBe("_import (2)/Two Files");
  });
});

describe("an audiobook of a book", () => {
  it("follows the title with its folder", async () => {
    const { db, call, addTwoFiles, audioPath } = await setup();
    const { body } = await addTwoFiles();
    const renamed = await call(`/books/${body.id}`, "PATCH", {
      title: "Renamed",
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body.files[0]?.path).toBe("Author, Ada/Renamed");
    expect(readdirSync(audioPath("Author, Ada/Renamed")).sort()).toEqual([
      "01 - One.mp3",
      "02 - Two.mp3",
      "notes.txt",
    ]);
    expect(existsSync(audioPath("Author, Ada/Two Files"))).toBe(false);
    expect(
      db
        .select()
        .from(audioTrack)
        .orderBy(audioTrack.position)
        .all()
        .map((t) => t.path),
    ).toEqual([
      "Author, Ada/Renamed/01 - One.mp3",
      "Author, Ada/Renamed/02 - Two.mp3",
    ]);
  });

  it("leaves an audiobook with a missing track where it is", async () => {
    const { call, addTwoFiles, audioPath } = await setup();
    const { body } = await addTwoFiles();
    rmSync(audioPath("Author, Ada/Two Files/02 - Two.mp3"));
    const renamed = await call(`/books/${body.id}`, "PATCH", {
      title: "Renamed",
    });
    expect(renamed.body.files[0]).toMatchObject({
      path: "Author, Ada/Two Files",
      missing: true,
      tracks: 2,
    });
    expect(readdirSync(audioPath("Author, Ada/Two Files")).sort()).toEqual([
      "01 - One.mp3",
      "notes.txt",
    ]);
  });

  it("skips a missing folder and reports the file as missing", async () => {
    const { call, addTwoFiles, audioPath } = await setup();
    const { body } = await addTwoFiles();
    rmSync(audioPath("Author, Ada"), { recursive: true });
    const renamed = await call(`/books/${body.id}`, "PATCH", {
      title: "Renamed",
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body.files[0]).toMatchObject({
      path: "Author, Ada/Two Files",
      missing: true,
    });
  });

  it("gets a new version under its name when only its empty folder is left", async () => {
    const { call, addTwoFiles, inImport, imported, audioPath } = await setup();
    const { body } = await addTwoFiles();
    const folder = audioPath("Author, Ada/Two Files");
    rmSync(folder, { recursive: true });
    mkdirSync(join(folder, "CD 1"), { recursive: true });
    inImport("book.m4b", "New/book.m4b");
    writeFileSync(audioPath("_import/New/notes.txt"), "notes");

    const replaced = await call(`/books/${body.id}/files`, "POST", {
      upload: await imported("New"),
      replace: true,
    });
    expect(replaced.body.files[0]?.path).toBe("Author, Ada/Two Files");

    rmSync(folder, { recursive: true });
    mkdirSync(folder);
    await call(`/files/${body.files[0]?.id}`, "DELETE");
    expect(existsSync(audioPath("Author, Ada"))).toBe(false);
  });

  it("takes its length for the book's and refuses another", async () => {
    const { call, addTwoFiles } = await setup();
    const { body } = await addTwoFiles();
    const refused = await call(`/books/${body.id}`, "PATCH", {
      duration: (body.duration ?? 0) + 1,
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("duration_from_audiobook");
    const same = await call(`/books/${body.id}`, "PATCH", {
      duration: body.duration,
    });
    expect(same.status).toBe(200);
  });

  it("removes the folder and keeps the length", async () => {
    const { db, call, inImport, audioPath, imported } = await setup();
    inImport("book.m4b", "Spike Book.m4b");
    const wanted = await call("/books", "POST", {
      title: "Spike Book",
      authors: ["Ada Author"],
      wantToRead: true,
    });
    const { body } = await call(`/books/${wanted.body.id}/files`, "POST", {
      upload: await imported("Spike Book.m4b"),
    });
    const file = body.files[0];
    const removed = await call(`/files/${file?.id}`, "DELETE");
    expect(removed.status).toBe(200);
    expect(existsSync(audioPath("Author, Ada"))).toBe(false);
    expect(db.select().from(audioTrack).all()).toEqual([]);
    expect(db.select().from(audioChapter).all()).toEqual([]);
    const after = await call(`/books/${body.id}`);
    expect(after.body.files).toEqual([]);
    expect(after.body.duration).toBe(body.duration);
  });

  it("is not downloaded as one file", async () => {
    const { call, addTwoFiles } = await setup();
    const { body } = await addTwoFiles();
    expect(body.files[0]?.url).toBeNull();
    const res = await call(`/files/${body.files[0]?.id}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("is_audiobook");
  });

  it("is filtered by the audiobook format", async () => {
    const { call, addTwoFiles } = await setup();
    const { body } = await addTwoFiles();
    await call("/books", "POST", { title: "Printed", wantToRead: true });
    const audio = await call("/books?format=audiobook");
    expect(audio.body.items.map((b) => b.id)).toEqual([body.id]);
    const ebook = await call("/books?format=ebook");
    expect(ebook.body.items).toEqual([]);
  });
});

describe("an uploaded audiobook", () => {
  async function uploaded(name = "Two Files") {
    const t = await setup();
    const id = await createUpload(t.paths, t.clock);
    const folder = t.audioPath("_uploads", id);
    copyFixture("01 one.mp3", join(folder, "01 one.mp3"));
    copyFixture("02 two.mp3", join(folder, "02 two.mp3"));
    t.twoFiles(name);
    return { ...t, id, folder };
  }

  it("inspects like the import entry of the same files", async () => {
    const { call, id, imported } = await uploaded();
    const fromUpload = await call(`/uploads/${id}`);
    const fromImport = await call(`/uploads/${await imported("Two Files")}`);
    expect(fromUpload.status).toBe(200);
    const same = ({ size, duration, tracks, chapters, candidate }: never) => ({
      size,
      duration,
      tracks,
      chapters,
      candidate,
    });
    const contents = (res: { body: unknown }) =>
      (res.body as { contents: never }).contents;
    const upload = same(contents(fromUpload));
    expect(upload).toEqual(same(contents(fromImport)));
    expect(upload).toMatchObject({ tracks: 2 });
  });

  it("refuses an upload that is incomplete", async () => {
    const { call, id, folder } = await uploaded();
    writeFileSync(join(folder, "03 three.mp3.part"), "x");
    expect((await call(`/uploads/${id}`)).body).toMatchObject({
      contents: null,
    });
    const partial = await call("/books", "POST", { title: "X", upload: id });
    expect(partial.status).toBe(409);
    expect(partial.body.error).toMatchObject({ code: "upload_incomplete" });
  });

  it("refuses an upload with no file", async () => {
    const { call, paths, clock } = await setup();
    const id = await createUpload(paths, clock);
    const res = await call("/books", "POST", { title: "X", upload: id });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("upload_incomplete");
  });

  it("answers 404 for an id of the right form that does not exist", async () => {
    const { call } = await setup();
    const res = await call("/uploads/00000000-0000-4000-8000-000000000000");
    expect(res.status).toBe(404);
  });

  it("stores it as the book's audiobook and removes the upload", async () => {
    const { call, id, audioPath } = await uploaded();
    const { status, body } = await call("/books", "POST", {
      title: "Two Files",
      authors: ["Ada Author"],
      upload: id,
    });
    expect(status).toBe(201);
    expect(body.files.map((f: { format: string }) => f.format)).toContain(
      "audio",
    );
    expect(readdirSync(audioPath("Author, Ada/Two Files")).sort()).toEqual([
      "01 - One.mp3",
      "02 - Two.mp3",
    ]);
    expect(existsSync(audioPath("_uploads", id))).toBe(false);
  });

  it("is attached to a book through the book's files", async () => {
    const { call, id, audioPath } = await uploaded();
    const book = await call("/books", "POST", {
      title: "Two Files",
      authors: ["Ada Author"],
      copy: {},
    });
    const res = await call(`/books/${book.body.id}/files`, "POST", {
      upload: id,
    });
    expect(res.status).toBe(201);
    expect(res.body.files).toMatchObject([
      { format: "audio", tracks: 2, url: null },
    ]);
    expect(existsSync(audioPath("_uploads", id))).toBe(false);
    const again = await call(`/books/${book.body.id}/files`, "POST", {
      upload: id,
    });
    expect(again.status).toBe(404);
  });

  it("is removed when discarded", async () => {
    const { call, id, folder } = await uploaded();
    const res = await call(`/uploads/${id}`, "DELETE");
    expect(res.status).toBe(204);
    expect(existsSync(folder)).toBe(false);
    expect((await call(`/uploads/${id}`, "DELETE")).status).toBe(204);
  });

  it("refuses a second upload of the same audiobook and discards it", async () => {
    const { call, paths, clock, audioPath, id } = await uploaded();
    const again = await createUpload(paths, clock);
    const folder = audioPath("_uploads", again);
    mkdirSync(folder, { recursive: true });
    copyFixture("01 one.mp3", join(folder, "01 one.mp3"));
    copyFixture("02 two.mp3", join(folder, "02 two.mp3"));
    const first = await call("/books", "POST", {
      title: "Two Files",
      authors: ["Ada Author"],
      upload: id,
    });
    expect(first.status).toBe(201);
    const second = await call("/books", "POST", {
      title: "Again",
      authors: ["Someone Else"],
      upload: again,
    });
    expect(second.status).toBe(409);
    expect(second.body.error).toMatchObject({ code: "duplicate_file" });
    expect((await call(`/uploads/${again}`)).status).toBe(409);
    expect((await call(`/uploads/${again}`, "DELETE")).status).toBe(204);
    expect(existsSync(folder)).toBe(false);
  });
});

type App = Awaited<ReturnType<typeof setup>>;

const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

/** Everything below `folder`: folders, files with their hash, links with their target. */
function treeOf(folder: string) {
  const tree: Record<string, string> = {};
  for (const name of readdirSync(folder, { recursive: true }).map(String)) {
    const path = join(folder, name);
    const found = lstatSync(path);
    if (found.isSymbolicLink()) tree[name] = `link to ${readlinkSync(path)}`;
    else if (found.isDirectory()) tree[name] = "folder";
    else tree[name] = sha256(readFileSync(path));
  }
  return tree;
}

const audioRow = ({ db }: App, bookId: string) =>
  db.select().from(bookFile).where(eq(bookFile.bookId, bookId)).get();

const trackRows = ({ db }: App, bookId: string) =>
  db
    .select({ track: audioTrack })
    .from(audioTrack)
    .innerJoin(bookFile, eq(bookFile.id, audioTrack.fileId))
    .where(eq(bookFile.bookId, bookId))
    .orderBy(audioTrack.position)
    .all()
    .map(({ track }) => track);

const trackPaths = (app: App, bookId: string) =>
  trackRows(app, bookId).map(({ path }) => path);

/** Every track is where its row says, with the bytes it had when it came. */
function expectPlayable(app: App, bookId: string) {
  const tracks = trackRows(app, bookId);
  expect(tracks.length).toBeGreaterThan(0);
  for (const { path, sha256: expected } of tracks) {
    expect(sha256(readFileSync(app.audioPath(path)))).toBe(expected);
  }
}

/** Puts the book's tracks where an earlier version or another pattern left them. */
function arrange(app: App, bookId: string, path: string, names: string[]) {
  const { db, audioPath } = app;
  const file = audioRow(app, bookId);
  const tracks = trackRows(app, bookId);
  // Out of the way first, as a folder may get the name of a file.
  tracks.forEach((track, i) => {
    renameSync(audioPath(track.path), audioPath(`arranged ${i}`));
  });
  tracks.forEach((track, i) => {
    const to = `${path}/${names[i]}`;
    mkdirSync(dirname(audioPath(to)), { recursive: true });
    renameSync(audioPath(`arranged ${i}`), audioPath(to));
    db.update(audioTrack)
      .set({ path: to })
      .where(eq(audioTrack.id, track.id))
      .run();
  });
  db.update(bookFile)
    .set({ path })
    .where(eq(bookFile.id, file?.id ?? ""))
    .run();
}

const setTitle = ({ db }: App, bookId: string, title: string) =>
  db.update(book).set({ title }).where(eq(book.id, bookId)).run();

const adminId = ({ db }: App) =>
  db.select({ id: user.id }).from(user).get()?.id ?? "";

/** A single-file audiobook, "Spike Book" by Ada Author unless told otherwise. */
async function addSingle(
  app: App,
  details: Record<string, unknown> = {},
  name = "Spike Book.m4b",
) {
  app.inImport("book.m4b", name);
  // Told apart from the others, as no file may be in the library twice.
  const padding = Buffer.from(`????free${JSON.stringify([details, name])}`);
  padding.writeUInt32BE(padding.length);
  appendFileSync(app.audioPath("_import", name), padding);
  const { status, body } = await app.call("/books", "POST", {
    title: "Spike Book",
    authors: ["Ada Author"],
    ...details,
    upload: await app.imported(name),
  });
  expect(status).toBe(201);
  return body.id;
}

describe("bringing an audiobook in line with the patterns", () => {
  it("does nothing for a book without one", async () => {
    const app = await setup();
    const { body } = await app.call("/books", "POST", {
      title: "Printed",
      wantToRead: true,
    });
    expect(await syncAudiobook(app.db, app.paths, body.id)).toBe("none");
  });

  it("touches no file of an audiobook that is in its place", async () => {
    const app = await setup();
    const { id } = (await app.addTwoFiles()).body;
    const before = treeOf(app.audiobookDir);
    const operations: string[] = [];
    disk.before = (operation) => operations.push(operation);

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("kept");
    expect(operations).toEqual([]);
    expect(treeOf(app.audiobookDir)).toEqual(before);
  });

  it("keeps two audiobooks apart whose files differ in their endings", async () => {
    const app = await setup();
    const add = async (fixture: string, name: string) => {
      app.inImport(fixture, name);
      const { body } = await app.call("/books", "POST", {
        title: "Dune",
        authors: ["Ada Author"],
        upload: await app.imported(name),
      });
      return body.id;
    };
    const ids = [
      await add("book.m4b", "Dune.m4b"),
      await add("01 one.mp3", "Dune.mp3"),
    ];
    expect(ids.map((id) => audioRow(app, id)?.path)).toEqual([
      "Author, Ada/Dune.m4b",
      "Author, Ada/Dune (2).mp3",
    ]);

    const operations: string[] = [];
    disk.before = (operation) => operations.push(operation);
    for (const id of ids) {
      expect(await syncAudiobook(app.db, app.paths, id)).toBe("kept");
      expectPlayable(app, id);
    }
    expect(operations).toEqual([]);
  });

  it("replaces a single file by one with another ending under the same name", async () => {
    const app = await setup();
    const id = await addSingle(app);
    app.inImport("01 one.mp3", "Other.mp3");
    const { status, body } = await app.call(`/books/${id}/files`, "POST", {
      upload: await app.imported("Other.mp3"),
      replace: true,
      force: true,
    });
    expect([status, body.error]).toEqual([201, undefined]);
    expect(readdirSync(app.audioPath("Author, Ada"))).toEqual([
      "Spike Book.mp3",
    ]);
    expectPlayable(app, id);
    expect(pendingEntries(app.db)).toEqual([]);
  });

  it("only corrects the row of a single file that is in its place", async () => {
    const app = await setup();
    const id = await addSingle(app);
    storeFilePatterns(app.db, {
      ...defaultPatterns,
      audiobook: "{author_sort}/{title}/{title}",
    });
    const path = "Author, Ada/Spike Book/Spike Book.m4b";
    arrange(app, id, "Author, Ada/Spike Book", ["Spike Book.m4b"]);
    const operations: string[] = [];
    disk.before = (operation) => operations.push(operation);

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("kept");
    expect(operations).toEqual([]);
    expect(audioRow(app, id)?.path).toBe(path);
    expect(trackPaths(app, id)).toEqual([path]);
  });

  it("keeps the rows but for their paths", async () => {
    const app = await setup();
    const { id } = (await app.addTwoFiles()).body;
    const file = audioRow(app, id);
    const tracks = trackRows(app, id);
    setTitle(app, id, "Renamed");

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(audioRow(app, id)).toEqual({
      ...file,
      path: "Author, Ada/Renamed",
    });
    expect(trackRows(app, id)).toEqual(
      tracks.map((track) => ({
        ...track,
        path: track.path.replace("Two Files", "Renamed"),
      })),
    );
  });

  it("swaps names", async () => {
    const app = await setup();
    storeFilePatterns(app.db, {
      ...defaultPatterns,
      tracks: "{title}/{track}",
    });
    const { id } = (await app.addTwoFiles()).body;
    const [first, second] = trackRows(app, id);
    const place = (trackId = "", position = 0) =>
      app.db
        .update(audioTrack)
        .set({ position })
        .where(eq(audioTrack.id, trackId))
        .run();
    place(first?.id, 2);
    place(second?.id, 0);
    place(first?.id, 1);

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(trackRows(app, id)).toMatchObject([
      { id: second?.id, path: "Two Files/01.mp3" },
      { id: first?.id, path: "Two Files/02.mp3" },
    ]);
    expectPlayable(app, id);
    expect(readdirSync(app.audioPath("Two Files")).sort()).toEqual([
      "01.mp3",
      "02.mp3",
      "notes.txt",
    ]);
  });

  it("dissolves disc folders", async () => {
    const app = await setup();
    const { id } = (await app.addTwoFiles()).body;
    const folder = "Author, Ada/Two Files";
    arrange(app, id, folder, ["CD 1/01.mp3", "CD 2/01.mp3"]);
    writeFileSync(app.audioPath(folder, "CD 2/.DS_Store"), "system");

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(readdirSync(app.audioPath(folder)).sort()).toEqual([
      "01 - One.mp3",
      "02 - Two.mp3",
      "notes.txt",
    ]);
    expectPlayable(app, id);
  });

  it("takes a single file out of its folder", async () => {
    const app = await setup();
    const id = await addSingle(app);
    arrange(app, id, "Author, Ada/Spike Book", ["Spike Book.m4b"]);
    writeFileSync(app.audioPath("Author, Ada/Spike Book/.DS_Store"), "system");

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(audioRow(app, id)?.path).toBe("Author, Ada/Spike Book.m4b");
    expect(readdirSync(app.audioPath("Author, Ada"))).toEqual([
      "Spike Book.m4b",
    ]);
    expectPlayable(app, id);
  });

  it("leaves no empty folder where a single file was", async () => {
    const app = await setup();
    const id = await addSingle(app);
    const old = "Author, Ada/Spike Book";
    arrange(app, id, old, ["CD 1/Spike Book.m4b"]);
    mkdirSync(app.audioPath(old, "CD 2"));
    mkdirSync(app.audioPath(old, "Extras/Pictures"), { recursive: true });
    writeFileSync(app.audioPath(old, "Extras/.DS_Store"), "system");

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(readdirSync(app.audioPath("Author, Ada"))).toEqual([
      "Spike Book.m4b",
    ]);
    expectPlayable(app, id);
  });

  it("takes a single file out of a folder that has the file's new name", async () => {
    const app = await setup();
    const id = await addSingle(app);
    arrange(app, id, "Author, Ada/Spike Book.m4b", ["Spike Book.m4b"]);

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(readdirSync(app.audioPath("Author, Ada"))).toEqual([
      "Spike Book.m4b",
    ]);
    expectPlayable(app, id);
  });

  it("gives a single file a folder of its own with what lies beside it", async () => {
    const app = await setup();
    const id = await addSingle(app);
    arrange(app, id, "Author, Ada/Old", ["Old.m4b"]);
    const old = app.audioPath("Author, Ada/Old");
    writeFileSync(join(old, "cover.jpg"), "cover");
    writeFileSync(join(old, ".hidden"), "hidden");
    mkdirSync(join(old, "Extras"));
    symlinkSync("../cover.jpg", join(old, "Extras/link"));
    symlinkSync("nowhere", join(old, "broken"));

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(treeOf(app.audioPath("Author, Ada"))).toEqual({
      "Spike Book": "folder",
      "Spike Book/Spike Book.m4b": trackRows(app, id)[0]?.sha256,
      "Spike Book/cover.jpg": sha256(Buffer.from("cover")),
      "Spike Book/.hidden": sha256(Buffer.from("hidden")),
      "Spike Book/Extras": "folder",
      "Spike Book/Extras/link": "link to ../cover.jpg",
      "Spike Book/broken": "link to nowhere",
    });
    expect(await syncAudiobook(app.db, app.paths, id)).toBe("kept");
  });

  it("follows a track whose name on disk has other letters", async () => {
    const app = await setup();
    const { id } = (await app.addTwoFiles()).body;
    const folder = "Author, Ada/Two Files";
    renameSync(
      app.audioPath(folder, "01 - One.mp3"),
      app.audioPath(folder, "01 - ONE.mp3"),
    );
    setTitle(app, id, "Renamed");
    const ignoresCase = existsSync(app.audioPath(folder, "01 - One.mp3"));

    expect(await syncAudiobook(app.db, app.paths, id)).toBe(
      ignoresCase ? "moved" : "missing",
    );
    expect(
      readdirSync(app.audioPath(ignoresCase ? "Author, Ada/Renamed" : folder)),
    ).toHaveLength(3);
  });

  it("changes only the case of a name", async () => {
    const app = await setup();
    const id = await addSingle(app, { title: "spike book" });
    const names = () => readdirSync(app.audioPath("Author, Ada"));
    expect(names()).toEqual(["spike book.m4b"]);
    setTitle(app, id, "Spike Book");

    const stop = stopBeforeCommit(app.db, [app.audiobookDir]);
    await expect(syncAudiobook(app.db, app.paths, id)).rejects.toThrow(
      "Stopped",
    );
    expect(names()).toEqual(["spike book.m4b"]);
    stop.restore();
    expect(names()).toEqual(["Spike Book.m4b"]);
    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);
    expect(names()).toEqual(["spike book.m4b"]);
    expectPlayable(app, id);

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(names()).toEqual(["Spike Book.m4b"]);
    expectPlayable(app, id);
  });

  it("changes only the case of a folder's name", async () => {
    const app = await setup();
    const { id } = (await app.addTwoFiles("two files")).body;
    setTitle(app, id, "Two Files");

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(readdirSync(app.audioPath("Author, Ada"))).toEqual(["Two Files"]);
    expectPlayable(app, id);
  });

  it("counts the files left where they are because something is missing", async () => {
    const app = await setup();
    const { id } = (await app.addTwoFiles()).body;
    expect(await syncFiles(app.db, app.paths, id)).toEqual({ missing: 0 });
    rmSync(app.audioPath("Author, Ada/Two Files/02 - Two.mp3"));
    expect(await syncFiles(app.db, app.paths, id)).toEqual({ missing: 1 });
  });
});

describe("e-books in the audiobook folder", () => {
  it.each(["shared", "separate"])(
    "are undone but for what an audiobook has by now, with a %s folder",
    async (folder) => {
      const dataDir = mkdtempSync(join(tmpdir(), "hootshelf-test-"));
      const isShared = folder === "shared";
      const audiobooks = join(dataDir, isShared ? "ebook" : "audiobook");
      const app = await setup(
        createTestApp({ AUDIOBOOK_DIR: audiobooks }, { dataDir }),
      );
      await app.addTwoFiles("Dune");
      const target = "Author, Ada/Dune/notes.txt";
      const path = join(app.ebookDir, target);
      mkdirSync(dirname(path), { recursive: true });
      if (!isShared) writeFileSync(path, "of an e-book");
      recordPending(app.db, {
        root: "ebook",
        fileId: null,
        target,
        aside: null,
      });
      vi.spyOn(console, "log").mockImplementation(() => {});
      await recoverReplacements(app.db, app.paths);
      expect(existsSync(path)).toBe(isShared);
      expect(existsSync(app.audioPath(target))).toBe(true);
    },
  );

  it("are not removed with an audiobook", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "hootshelf-test-"));
    const app = await setup(
      createTestApp({ AUDIOBOOK_DIR: join(dataDir, "ebook") }, { dataDir }),
    );
    storeFilePatterns(app.db, {
      ...defaultPatterns,
      ebook: "{author_sort}/{title}/{title}",
    });
    const { id } = (await app.addTwoFiles("Dune")).body;
    const upload = await app.upload(app.token, [
      { name: "book.pdf", bytes: buildPdf("Dune") },
    ]);
    const { body } = await app.call(`/books/${id}/files`, "POST", { upload });
    const ebook = body.files.find(({ format }) => format === "pdf");
    expect(ebook?.path).toBe("Author, Ada/Dune (2)/Dune.pdf");

    const audiobook = audioRow(app, id);
    expect(audiobook?.path).toBe("Author, Ada/Dune");
    const removed = await app.call(`/files/${audiobook?.id}`, "DELETE");
    expect(removed.status).toBe(200);
    expect(existsSync(app.audioPath("Author, Ada/Dune"))).toBe(false);
    expect(existsSync(app.audioPath(ebook?.path ?? ""))).toBe(true);
  });
});

describe("audiobooks of other books", () => {
  const seriesPatterns =
    patternLayouts.find(({ id }) => id === "series")?.patterns ??
    defaultPatterns;

  describe.each([["dune", "messiah"] as const, ["messiah", "dune"] as const])(
    "with %s stored before %s",
    (...order) => {
      it.each(["dune", "messiah"] as const)(
        "removes %s and leaves the other",
        async (removed) => {
          const app = await setup();
          storeFilePatterns(app.db, seriesPatterns);
          const add = {
            async dune() {
              app.twoFiles("Dune");
              const { body } = await app.call("/books", "POST", {
                title: "Dune",
                authors: ["Frank Herbert"],
                upload: await app.imported("Dune"),
              });
              return body.id;
            },
            messiah: () =>
              addSingle(app, {
                title: "Dune Messiah",
                authors: ["Frank Herbert"],
                seriesName: "Dune",
                seriesPosition: 2,
              }),
          };
          const ids = { dune: "", messiah: "" };
          for (const name of order) ids[name] = await add[name]();
          expect(audioRow(app, ids[order[0]])?.path).not.toContain("(2)");
          expect(audioRow(app, ids[order[1]])?.path).toContain("Dune (2)");

          const file = audioRow(app, ids[removed]);
          const paths = trackPaths(app, ids[removed]);
          const res = await app.call(`/files/${file?.id}`, "DELETE");
          expect(res.status).toBe(200);

          expect(paths.some((path) => existsSync(app.audioPath(path)))).toBe(
            false,
          );
          expectPlayable(app, removed === "dune" ? ids.messiah : ids.dune);
        },
      );
    },
  );

  /** Holds the first file operation that `isNext` picks until `release` is called. */
  function holdNext(
    isNext: (operation: string, ...paths: string[]) => boolean,
    otherwise?: typeof disk.before,
  ) {
    const reached = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    let isHeld = false;
    disk.before = (operation, ...paths) => {
      if (!isHeld && isNext(operation, ...paths)) {
        isHeld = true;
        reached.resolve();
        return released.promise;
      }
      return otherwise?.(operation, ...paths);
    };
    return { reached: reached.promise, release: () => released.resolve() };
  }

  it("keeps a folder that empties while another is copied into it", async () => {
    const app = await setup();
    const gone = audioRow(app, await addSingle(app, { title: "Gone" }));
    // As from another disk, where the copy takes its time.
    const held = holdNext((operation) => operation === "cp", crossDevice);
    const adding = addSingle(app, { title: "Coming" });
    await held.reached;
    // As if the copy had not begun to show.
    expect(readdirSync(app.audioPath("Author, Ada"))).toEqual(["Gone.m4b"]);

    const removed = await app.call(`/files/${gone?.id}`, "DELETE");
    expect(removed.status).toBe(200);
    held.release();

    expectPlayable(app, await adding);
    expect(readdirSync(app.audioPath("Author, Ada"))).toEqual(["Coming.m4b"]);
  });

  it("keeps a folder that empties while another is moved into it", async () => {
    const app = await setup();
    const gone = audioRow(app, await addSingle(app, { title: "Gone" }));
    const id = await addSingle(app, { title: "Coming", authors: ["Homer"] });
    app.db
      .update(book)
      .set({ sortAs: "Author, Ada" })
      .where(eq(book.id, id))
      .run();
    const held = holdNext((operation) => operation === "rename");
    const moving = syncAudiobook(app.db, app.paths, id);
    await held.reached;

    const removed = await app.call(`/files/${gone?.id}`, "DELETE");
    expect(removed.status).toBe(200);
    held.release();

    expect(await moving).toBe("moved");
    expectPlayable(app, id);
    expect(readdirSync(app.audiobookDir).sort()).toEqual([
      "Author, Ada",
      "_import",
      "_uploads",
    ]);
  });

  it("gives two that come at the same time different names", async () => {
    const app = await setup();
    const held = holdNext((operation) => operation === "cp", crossDevice);
    const first = addSingle(app, { title: "Same" }, "1.m4b");
    await held.reached;
    const second = await addSingle(app, { title: "Same" }, "2.m4b");
    held.release();

    expect(audioRow(app, second)?.path).toBe("Author, Ada/Same (2).m4b");
    expect(audioRow(app, await first)?.path).toBe("Author, Ada/Same.m4b");
    expectPlayable(app, second);
    expectPlayable(app, await first);
  });
});

describe("a database from before a move", () => {
  const seriesPatterns =
    patternLayouts.find(({ id }) => id === "series")?.patterns ??
    defaultPatterns;

  /**
   * Moves the audiobooks to where `patterns` want them, then has the rows name
   * their old places again, as after restoring only the database.
   */
  async function moveAndRestore(
    app: App,
    ids: string[],
    patterns: FilePatterns,
  ) {
    const files = app.db.select().from(bookFile).all();
    const tracks = app.db.select().from(audioTrack).all();
    storeFilePatterns(app.db, patterns);
    for (const id of ids) {
      expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    }
    storeFilePatterns(app.db, defaultPatterns);
    for (const { id, path } of files) {
      app.db.update(bookFile).set({ path }).where(eq(bookFile.id, id)).run();
    }
    for (const { id, path } of tracks) {
      app.db
        .update(audioTrack)
        .set({ path })
        .where(eq(audioTrack.id, id))
        .run();
    }
  }

  /** "Dune", whose row names the folder that its series has by now. */
  async function restoredSeries() {
    const app = await setup();
    app.twoFiles("Dune");
    const inSeries = { authors: ["Ada Author"], seriesName: "Dune" };
    const dune = await app.call("/books", "POST", {
      ...inSeries,
      title: "Dune",
      seriesPosition: 1,
      upload: await app.imported("Dune"),
    });
    const messiah = await addSingle(app, {
      ...inSeries,
      title: "Dune Messiah",
      seriesPosition: 2,
    });
    await moveAndRestore(app, [dune.body.id, messiah], seriesPatterns);
    const file = audioRow(app, dune.body.id);
    expect(file?.path).toBe("Author, Ada/Dune");
    expect(readdirSync(app.audioPath("Author, Ada/Dune")).sort()).toEqual([
      "01 - Dune",
      "02 - Dune Messiah.m4b",
    ]);
    const before = treeOf(app.audioPath("Author, Ada"));
    return { ...app, id: dune.body.id, fileId: file?.id ?? "", before };
  }

  it("lets a missing audiobook be removed without the folder it had", async () => {
    const app = await restoredSeries();
    const removed = await app.call(`/files/${app.fileId}`, "DELETE");
    expect(removed.status).toBe(200);
    expect(treeOf(app.audioPath("Author, Ada"))).toEqual(app.before);
    expect(audioRow(app, app.id)).toBeUndefined();
  });

  it("lets a missing audiobook be removed with others", async () => {
    const app = await restoredSeries();
    const removed = await app.call("/books/remove", "POST", {
      bookIds: [app.id],
    });
    expect(removed.body).toEqual({ removed: 1, kept: [], inLibrary: [] });
    expect(treeOf(app.audioPath("Author, Ada"))).toEqual(app.before);
  });

  it("puts a new version of a missing audiobook beside the folder it had", async () => {
    const app = await restoredSeries();
    app.inImport("book.m4b", "New/book.m4b");
    writeFileSync(app.audioPath("_import/New/notes.txt"), "notes");
    const { status } = await app.call(`/books/${app.id}/files`, "POST", {
      upload: await app.imported("New"),
      replace: true,
    });
    expect(status).toBe(201);
    expect(audioRow(app, app.id)?.path).toBe("Author, Ada/Dune (2)");
    expectPlayable(app, app.id);
    expect(treeOf(app.audioPath("Author, Ada"))).toMatchObject(app.before);
  });

  /** "First", whose row names the file that "Second" has by now. */
  async function restoredNames() {
    const app = await setup();
    const id = await addSingle(app, { title: "First" });
    const second = await addSingle(app, { title: "Second" });
    const file = audioRow(app, id);
    renameSync(
      app.audioPath("Author, Ada/Second.m4b"),
      app.audioPath("Author, Ada/First.m4b"),
    );
    const before = treeOf(app.audioPath("Author, Ada"));
    expect(before).toEqual({
      "First.m4b": trackRows(app, second)[0]?.sha256,
    });
    return { ...app, id, fileId: file?.id ?? "", before };
  }

  it("leaves another's file when one of its name is removed", async () => {
    const app = await restoredNames();
    const removed = await app.call(`/files/${app.fileId}`, "DELETE");
    expect(removed.status).toBe(200);
    expect(treeOf(app.audioPath("Author, Ada"))).toEqual(app.before);
  });

  it("leaves another's file when one of its name is replaced", async () => {
    const app = await restoredNames();
    app.inImport("01 one.mp3", "New.mp3");
    const { status } = await app.call(`/books/${app.id}/files`, "POST", {
      upload: await app.imported("New.mp3"),
      replace: true,
    });
    expect(status).toBe(201);
    expect(audioRow(app, app.id)?.path).toBe("Author, Ada/First (2).mp3");
    expect(treeOf(app.audioPath("Author, Ada"))).toMatchObject(app.before);
  });

  it("takes only its own file out of a folder it shares by now", async () => {
    const app = await setup();
    const id = await addSingle(app, { title: "Dune" });
    await addSingle(app, { title: "Dune Messiah" });
    arrange(app, id, "Author, Ada/Dune", ["Dune.m4b"]);
    const shared = app.audioPath("Author, Ada/Dune/Dune Messiah.m4b");
    renameSync(app.audioPath("Author, Ada/Dune Messiah.m4b"), shared);

    expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
    expect(audioRow(app, id)?.path).toBe("Author, Ada/Dune.m4b");
    expectPlayable(app, id);
    expect(existsSync(shared)).toBe(true);
  });

  it("leaves a folder with another's file when its audiobook is removed", async () => {
    const app = await setup();
    const id = await addSingle(app, { title: "Dune" });
    await addSingle(app, { title: "Dune Messiah" });
    arrange(app, id, "Author, Ada/Dune", ["Dune.m4b"]);
    const shared = app.audioPath("Author, Ada/Dune/Dune Messiah.m4b");
    renameSync(app.audioPath("Author, Ada/Dune Messiah.m4b"), shared);

    const { body } = await app.call(`/books/${id}`);
    await app.call(`/files/${body.files[0]?.id}`, "DELETE");
    expect(existsSync(shared)).toBe(true);
  });
});

/** Takes the audiobook folder away, as a network folder that drops out, until the returned function is called. */
function unmount({ audiobookDir }: App) {
  const away = `${audiobookDir}.away`;
  renameSync(audiobookDir, away);
  mkdirSync(audiobookDir);
  return () => {
    rmSync(audiobookDir, { recursive: true });
    renameSync(away, audiobookDir);
  };
}

/** Fails a rename as between two disks, unless it stays in its folder. */
function crossDevice(operation: string, from = "", to = "") {
  if (operation === "rename" && dirname(from) !== dirname(to)) {
    throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
  }
}

describe("cross-device move", () => {
  const exdevRename = () =>
    Promise.reject(
      Object.assign(new Error("EXDEV: cross-device link not permitted"), {
        code: "EXDEV",
      }),
    );

  it("falls back to copy, verify and remove on EXDEV for directories", async () => {
    const { audioPath } = await setup();
    const src = audioPath("_import", "Cross Device");
    const nested = join(src, "Disc 1");
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(src, "01.mp3"), "track-one-bytes");
    writeFileSync(join(nested, "02.mp3"), "track-two-bytes");

    const dst = audioPath("Author, Ada", "Cross Device");
    mkdirSync(audioPath("Author, Ada"), { recursive: true });

    await movePath(src, dst, { rename: exdevRename });

    expect(existsSync(src)).toBe(false);
    expect(readFileSync(join(dst, "01.mp3"), "utf8")).toBe("track-one-bytes");
    expect(readFileSync(join(dst, "Disc 1", "02.mp3"), "utf8")).toBe(
      "track-two-bytes",
    );
  });

  it("falls back to copy, verify and remove on EXDEV for single files", async () => {
    const { audioPath } = await setup();
    const srcDir = audioPath("_import");
    const dstDir = audioPath("Author, Ada", "Single");
    mkdirSync(srcDir, { recursive: true });
    mkdirSync(dstDir, { recursive: true });
    const src = join(srcDir, "book.m4b");
    const dst = join(dstDir, "book.m4b");
    writeFileSync(src, "m4b-audio-payload");

    await movePath(src, dst, { rename: exdevRename });

    expect(existsSync(src)).toBe(false);
    expect(readFileSync(dst, "utf8")).toBe("m4b-audio-payload");
  });

  it("copies a link as it is", async () => {
    const { audioPath } = await setup();
    mkdirSync(audioPath("_import"), { recursive: true });
    symlinkSync("../elsewhere.jpg", audioPath("_import/cover.jpg"));

    await movePath(audioPath("_import/cover.jpg"), audioPath("cover.jpg"), {
      rename: (from, to) =>
        String(from).endsWith("cover.jpg")
          ? exdevRename()
          : Promise.resolve(renameSync(from, to)),
    });

    expect(readlinkSync(audioPath("cover.jpg"))).toBe("../elsewhere.jpg");
    expect(readdirSync(audioPath("_import"))).toEqual([]);
  });

  it("rethrows non-EXDEV rename errors without removing the source", async () => {
    const { audioPath } = await setup();
    const src = audioPath("_import", "Locked");
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, "01.mp3"), "data");
    const dst = audioPath("Author, Ada", "Locked");

    const eaccesRename = () =>
      Promise.reject(Object.assign(new Error("EACCES"), { code: "EACCES" }));

    await expect(
      movePath(src, dst, { rename: eaccesRename }),
    ).rejects.toMatchObject({
      code: "EACCES",
    });
    expect(existsSync(join(src, "01.mp3"))).toBe(true);
    expect(existsSync(dst)).toBe(false);
  });

  it("copies under a temporary name, so a copy failing halfway leaves nothing at the destination", async () => {
    const { audioPath } = await setup();
    const src = audioPath("_import", "Halfway");
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, "01.mp3"), "track-one-bytes");
    writeFileSync(join(src, "02.mp3"), "track-two-bytes");
    const parent = audioPath("Author, Ada");
    mkdirSync(parent, { recursive: true });
    const dst = join(parent, "Halfway");

    const copiedTo: string[] = [];
    const halfwayCopy = async (from: string | URL, to: string | URL) => {
      copiedTo.push(String(to));
      mkdirSync(String(to));
      copyFileSync(join(String(from), "01.mp3"), join(String(to), "01.mp3"));
      throw new Error("ENOSPC: no space left on device");
    };
    await expect(
      movePath(src, dst, { rename: exdevRename, cp: halfwayCopy }),
    ).rejects.toThrow("ENOSPC");

    expect(basename(copiedTo[0] ?? "")).toMatch(/^\.moving-[0-9a-f-]{36}$/);
    expect(existsSync(dst)).toBe(false);
    expect(readdirSync(parent)).toEqual([]);
    expect(readdirSync(src).sort()).toEqual(["01.mp3", "02.mp3"]);
  });
});

describe("recovering at startup", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("brings back an audiobook whose replacement stopped before the commit", async () => {
    const app = await setup();
    const { db, paths, clock, call, addTwoFiles, inImport, audioPath } = app;
    const first = await addTwoFiles("First");
    const fileId = first.body.files[0]?.id ?? "";
    const names = ["01 - One.mp3", "02 - Two.mp3"];
    const before = names.map((name) =>
      readFileSync(audioPath("Author, Ada/First", name)),
    );
    inImport("book.m4b", "Spike Book.m4b");
    const spike = await readStaged(
      db,
      await importEntry(paths, "Spike Book.m4b"),
    );
    const userId = db.select({ id: user.id }).from(user).get()?.id ?? "";

    const stop = stopBeforeCommit(db, [paths.audiobookDir]);
    await expect(
      storeAudiobook(db, paths, clock, userId, first.body.id, spike, true),
    ).rejects.toThrow("Stopped");
    stop.restore();
    // As the stop left it: the old audiobook aside, the new one in its place.
    const asides = () =>
      readdirSync(paths.audiobookDir).filter((name) =>
        name.startsWith(".replaced-"),
      );
    expect(asides()).toHaveLength(1);
    expect(readdirSync(audioPath("Author, Ada"))).toEqual(["First.m4b"]);
    expect(pendingEntries(db)).toHaveLength(1);

    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(db, paths);

    expect(asides()).toEqual([]);
    expect(pendingEntries(db)).toEqual([]);
    expect(readdirSync(audioPath("Author, Ada"))).toEqual(["First"]);
    expect(readdirSync(audioPath("Author, Ada/First")).sort()).toEqual([
      ...names,
      "notes.txt",
    ]);
    expect(existsSync(audioPath("_import/Spike Book.m4b"))).toBe(true);
    const after = await call(`/books/${first.body.id}`);
    expect(after.body.files[0]).toMatchObject({
      id: fileId,
      path: "Author, Ada/First",
      missing: false,
      tracks: 2,
    });
    for (const [position, bytes] of before.entries()) {
      const res = await app.request(
        `/api/v1/files/${fileId}/tracks/${position}`,
        { token: app.token },
      );
      expect(res.status).toBe(200);
      expect(Buffer.from(await res.arrayBuffer())).toEqual(bytes);
    }
  });

  /**
   * Stores `staged` as a new book's audiobook at `path`, stopped before the
   * commit, then recovers.
   */
  async function stoppedAdd(
    app: Awaited<ReturnType<typeof setup>>,
    staged: Staged,
    path = "Author, Ada/Stopped/01 - One.mp3",
  ) {
    const { db, paths, clock, call } = app;
    const created = await call("/books", "POST", {
      title: "Stopped",
      authors: ["Ada Author"],
      copy: {},
    });
    const userId = db.select({ id: user.id }).from(user).get()?.id ?? "";
    const stop = stopBeforeCommit(db, [paths.audiobookDir]);
    await expect(
      storeAudiobook(db, paths, clock, userId, created.body.id, staged),
    ).rejects.toThrow("Stopped");
    stop.restore();
    expect(pendingEntries(db)).toHaveLength(1);
    expect(existsSync(app.audioPath(path))).toBe(true);

    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(db, paths);

    expect(pendingEntries(db)).toEqual([]);
    expect(existsSync(app.audioPath("Author, Ada"))).toBe(false);
    expect(db.select().from(bookFile).all()).toEqual([]);
  }

  it("puts an uploaded audiobook back that stopped before the commit", async () => {
    const app = await setup();
    const { db, paths, clock, audioPath } = app;
    const id = await createUpload(paths, clock);
    const folder = audioPath("_uploads", id);
    copyFixture("01 one.mp3", join(folder, "01 one.mp3"));
    copyFixture("02 two.mp3", join(folder, "02 two.mp3"));
    const opened = await openUpload(db, paths, id);
    if (opened.kind !== "audiobook") throw new Error("Not an audiobook");
    const before = ["01 one.mp3", "02 two.mp3"].map((name) =>
      readFileSync(join(folder, name)),
    );

    await stoppedAdd(app, opened.staged);

    expect(readdirSync(folder).sort()).toEqual(["01 one.mp3", "02 two.mp3"]);
    expect(
      ["01 one.mp3", "02 two.mp3"].map((name) =>
        readFileSync(join(folder, name)),
      ),
    ).toEqual(before);
  });

  it("puts an import entry back that stopped before the commit", async () => {
    const app = await setup();
    const { db, paths, twoFiles, audioPath } = app;
    twoFiles("Entry");
    const entry = audioPath("_import", "Entry");
    const before = readdirSync(entry)
      .sort()
      .map((name) => [name, readFileSync(join(entry, name))] as const);
    const staged = await readStaged(db, await importEntry(paths, "Entry"));

    await stoppedAdd(app, staged);

    expect(
      readdirSync(entry)
        .sort()
        .map((name) => [name, readFileSync(join(entry, name))]),
    ).toEqual(before);
  });

  it("puts a single-file audiobook back that stopped before the commit", async () => {
    const app = await setup();
    const { db, paths, inImport, audioPath } = app;
    inImport("book.m4b", "Spike Book.m4b");
    const file = audioPath("_import", "Spike Book.m4b");
    const before = readFileSync(file);
    const staged = await readStaged(
      db,
      await importEntry(paths, "Spike Book.m4b"),
    );

    await stoppedAdd(app, staged, "Author, Ada/Stopped.m4b");

    expect(readFileSync(file)).toEqual(before);
    expect(readdirSync(audioPath("_import"))).toEqual(["Spike Book.m4b"]);
  });

  it("moves an audiobook back whose move stopped before the commit", async () => {
    const { db, paths, call, addTwoFiles, audioPath, request, token } =
      await setup();
    const { body } = await addTwoFiles();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const stop = stopBeforeCommit(db, [paths.audiobookDir]);
    await call(`/books/${body.id}`, "PATCH", { title: "Renamed" });
    stop.restore();
    expect(existsSync(audioPath("Author, Ada/Renamed/01 - One.mp3"))).toBe(
      true,
    );

    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(db, paths);

    expect(readdirSync(audioPath("Author, Ada/Two Files")).sort()).toEqual([
      "01 - One.mp3",
      "02 - Two.mp3",
      "notes.txt",
    ]);
    expect(existsSync(audioPath("Author, Ada/Renamed"))).toBe(false);
    const after = await call(`/books/${body.id}`);
    expect(after.body.files[0]).toMatchObject({
      path: "Author, Ada/Two Files",
      missing: false,
    });
    for (const position of [0, 1]) {
      const track = await request(
        `/api/v1/files/${body.files[0]?.id}/tracks/${position}`,
        { token },
      );
      expect(track.status).toBe(200);
    }
  });

  /** An entry as a server that stopped leaves it, with its files in place. */
  function interrupted(
    app: App,
    entry: Partial<PendingReplace>,
    files: Record<string, string>,
  ) {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(app.audioPath(path)), { recursive: true });
      writeFileSync(app.audioPath(path), content);
    }
    recordPending(app.db, {
      root: "audiobook",
      fileId: null,
      target: null,
      aside: null,
      ...entry,
    });
  }

  const filesOf = (app: App) =>
    Object.fromEntries(
      Object.entries(treeOf(app.audiobookDir))
        .filter(([, content]) => content !== "folder")
        .map(([path]) => [path, readFileSync(app.audioPath(path), "utf8")]),
    );

  const aside = ".replaced-11111111-1111-4111-8111-111111111111";

  it("undoes a move that stopped halfway", async () => {
    const app = await setup();
    interrupted(
      app,
      {
        aside: { path: aside, from: "A/Old" },
        moves: [
          { from: `${aside}/CD 1/1.mp3`, to: "A/New/01 - One.mp3" },
          { from: `${aside}/CD 2/1.mp3`, to: "A/New/02 - Two.mp3" },
        ],
      },
      { "A/New/01 - One.mp3": "one", [`${aside}/CD 2/1.mp3`]: "two" },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);

    expect(filesOf(app)).toEqual({
      "A/Old/CD 1/1.mp3": "one",
      "A/Old/CD 2/1.mp3": "two",
    });
    expect(readdirSync(app.audiobookDir)).toEqual(["A"]);
    expect(readdirSync(app.audioPath("A"))).toEqual(["Old"]);
    expect(pendingEntries(app.db)).toEqual([]);
  });

  it("leaves the audiobook alone when a replacement had not begun", async () => {
    const app = await setup();
    const files = {
      "A/Book/01 - One.mp3": "the current one",
      "_import/Book/one.mp3": "the new one",
    };
    interrupted(
      app,
      {
        aside: { path: aside, from: "A/Book" },
        moves: [{ from: "_import/Book/one.mp3", to: "A/Book/01 - One.mp3" }],
      },
      files,
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);

    expect(filesOf(app)).toEqual(files);
    expect(pendingEntries(app.db)).toEqual([]);
  });

  it("drops the copy when the original is still there, but no other file", async () => {
    const app = await setup();
    interrupted(
      app,
      {
        moves: [
          { from: "_import/B/1.mp3", to: "A/B/01.mp3" },
          { from: "_import/B/2.mp3", to: "A/B/02.mp3" },
        ],
      },
      {
        "_import/B/1.mp3": "one",
        "A/B/01.mp3": "one",
        "_import/B/2.mp3": "two",
        "A/B/02.mp3": "of someone else",
      },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);

    expect(filesOf(app)).toEqual({
      "_import/B/1.mp3": "one",
      "_import/B/2.mp3": "two",
      "A/B/02.mp3": "of someone else",
    });
  });

  it("puts the files back into a folder that got others meanwhile", async () => {
    const app = await setup();
    interrupted(
      app,
      {
        aside: { path: aside, from: "A/Book" },
        moves: [{ from: `${aside}/1.mp3`, to: "A/Book/01.mp3" }],
      },
      {
        "A/Book/01.mp3": "one",
        "A/Book/metadata.json": "of another program",
        [`${aside}/CD 2/2.mp3`]: "two",
      },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);

    expect(filesOf(app)).toEqual({
      "A/Book/1.mp3": "one",
      "A/Book/CD 2/2.mp3": "two",
      "A/Book/metadata.json": "of another program",
    });
    expect(readdirSync(app.audiobookDir)).toEqual(["A"]);
  });

  it("keeps what it cannot put back, and goes on with the next change", async () => {
    const app = await setup();
    interrupted(
      app,
      { aside: { path: aside, from: "A/Book" }, moves: [] },
      {
        "A/Book/notes.txt": "of another program",
        [`${aside}/1.mp3`]: "one",
        [`${aside}/notes.txt`]: "ours",
      },
    );
    interrupted(
      app,
      { moves: [{ from: "_import/2.mp3", to: "A/2.mp3" }] },
      { "A/2.mp3": "two" },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);

    expect(filesOf(app)).toEqual({
      "A/Book/1.mp3": "one",
      "A/Book/notes.txt": "of another program",
      [`${aside}/notes.txt`]: "ours",
      "_import/2.mp3": "two",
    });
    expect(pendingEntries(app.db)).toHaveLength(1);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(app.audioPath(aside)),
    );

    rmSync(app.audioPath("A/Book/notes.txt"));
    await recoverReplacements(app.db, app.paths);
    expect(filesOf(app)).toMatchObject({ "A/Book/notes.txt": "ours" });
    expect(pendingEntries(app.db)).toEqual([]);
  });

  it("goes on after an e-book that cannot be put back", async () => {
    const app = await setup();
    const ebookAside = "A/.replaced-22222222-2222-4222-8222-222222222222.tmp";
    mkdirSync(join(app.ebookDir, "A"), { recursive: true });
    writeFileSync(join(app.ebookDir, ebookAside), "the only copy");
    // Before the other entries, which have random keys.
    setMeta(
      app.db,
      "pending_replace:0",
      JSON.stringify({
        root: "ebook",
        fileId: null,
        target: "A/Dune.epub",
        aside: { path: ebookAside, from: "A/Dune.epub" },
      } satisfies PendingReplace),
    );
    interrupted(
      app,
      { moves: [{ from: "_import/2.mp3", to: "A/2.mp3" }] },
      { "A/2.mp3": "two" },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    disk.before = (_, path) => {
      if (path?.startsWith(app.ebookDir)) throw new Error("No e-book disk");
    };
    await recoverReplacements(app.db, app.paths);

    expect(filesOf(app)).toEqual({ "_import/2.mp3": "two" });
    expect(pendingEntries(app.db).map(({ key }) => key)).toEqual([
      "pending_replace:0",
    ]);
    expect(warn).toHaveBeenCalledOnce();

    disk.before = undefined;
    await recoverReplacements(app.db, app.paths);
    expect(readFileSync(join(app.ebookDir, "A/Dune.epub"), "utf8")).toBe(
      "the only copy",
    );
    expect(pendingEntries(app.db)).toEqual([]);
  });

  it("names one file of many in the log", async () => {
    const app = await setup();
    const names = ["1.mp3", "2.mp3", "3.mp3"];
    interrupted(
      app,
      {
        moves: names.map((name) => ({
          from: `_import/Dune/${name}`,
          to: `A/Dune/${name}`,
        })),
      },
      { "A/Dune/1.mp3": "one" },
    );
    interrupted(
      app,
      { moves: [{ from: "_import/Emma.m4b", to: "A/Emma.m4b" }] },
      { "A/Emma.m4b": "emma" },
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);

    expect(log.mock.calls.flat().sort()).toEqual([
      "Interrupted audiobook replacement undone: restored _import/Dune/1.mp3 and 2 more",
      "Interrupted audiobook replacement undone: restored _import/Emma.m4b",
    ]);
  });

  it("waits for a folder that is not mounted", async () => {
    const app = await setup();
    const files = { [`${aside}/1.mp3`]: "one" };
    interrupted(
      app,
      {
        aside: { path: aside, from: "A/Book" },
        moves: [{ from: `${aside}/1.mp3`, to: "A/New/01.mp3" }],
      },
      files,
    );
    interrupted(
      app,
      { moves: [{ from: "_import/2.mp3", to: "A/2.mp3" }] },
      { "A/2.mp3": "two" },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const mount = unmount(app);
    await recoverReplacements(app.db, app.paths);
    expect(pendingEntries(app.db)).toHaveLength(2);

    mount();
    await recoverReplacements(app.db, app.paths);
    expect(filesOf(app)).toEqual({
      "A/Book/1.mp3": "one",
      "_import/2.mp3": "two",
    });
    expect(pendingEntries(app.db)).toEqual([]);
  });

  it("does not take a file that is back for a new one", async () => {
    const app = await setup();
    const files = {
      "A/Book/1.mp3": "one",
      "A/Book/2.mp3": "two",
      "A/Book/metadata.json": "of another program",
      "_import/Book/1.mp3": "one",
      "_import/Book/2.mp3": "two",
    };
    // Replaced by the same files, which are back in the import folder.
    interrupted(
      app,
      {
        aside: { path: aside, from: "A/Book" },
        moves: [
          { from: "_import/Book/1.mp3", to: "A/Book/1.mp3" },
          { from: "_import/Book/2.mp3", to: "A/Book/2.mp3" },
        ],
      },
      {
        [`${aside}/1.mp3`]: "one",
        [`${aside}/2.mp3`]: "two",
        "_import/Book/1.mp3": "one",
        "_import/Book/2.mp3": "two",
        "A/Book/metadata.json": "of another program",
      },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let renamed = 0;
    disk.before = (operation) => {
      if (operation === "rename" && ++renamed > 1) throw new Error("Stopped");
    };
    await recoverReplacements(app.db, app.paths);
    expect(filesOf(app)).not.toEqual(files);
    disk.before = undefined;
    await recoverReplacements(app.db, app.paths);

    expect(filesOf(app)).toEqual(files);
    expect(pendingEntries(app.db)).toEqual([]);
  });

  it("undoes what an earlier version recorded", async () => {
    const app = await setup();
    interrupted(
      app,
      { target: "A/Folder", origin: { path: "_import/Folder" } },
      { "A/Folder/1.mp3": "one" },
    );
    interrupted(
      app,
      { target: "A/Single", origin: { path: "_import", file: "2.m4b" } },
      { "A/Single/2.m4b": "two" },
    );
    interrupted(
      app,
      {
        target: "A/Book",
        origin: { path: "_import/New" },
        aside: { path: aside, from: "A/Book" },
      },
      { "A/Book/3.mp3": "new", [`${aside}/3.mp3`]: "current" },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(app.db, app.paths);

    expect(filesOf(app)).toEqual({
      "_import/Folder/1.mp3": "one",
      "_import/2.m4b": "two",
      "_import/New/3.mp3": "new",
      "A/Book/3.mp3": "current",
    });
    expect(pendingEntries(app.db)).toEqual([]);
  });

  describe("a change that is interrupted", () => {
    beforeEach(() => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    /** Two tracks and others beside them, new ones once they are stored. */
    async function stagedFolder(app: App, n: number) {
      const folder = app.audioPath("_import/New");
      if (!existsSync(join(folder, "cover.txt"))) {
        app.inImport("01 one.mp3", "New/CD 1/1.mp3");
        app.inImport("02 two.mp3", "New/CD 2/1.mp3");
        appendFileSync(join(folder, "CD 1/1.mp3"), `${n}`);
        appendFileSync(join(folder, "CD 2/1.mp3"), `${n}`);
        writeFileSync(join(folder, "cover.txt"), `cover ${n}`);
        writeFileSync(join(folder, "CD 1/.hidden"), `hidden ${n}`);
        rmSync(join(folder, "CD 2/link"), { force: true });
        symlinkSync("../cover.txt", join(folder, "CD 2/link"));
      }
      return readStaged(app.db, await importEntry(app.paths, "New"));
    }
    const store = async (app: App, id: string, n: number) => {
      const staged = await stagedFolder(app, n);
      return () =>
        storeAudiobook(
          app.db,
          app.paths,
          app.clock,
          adminId(app),
          id,
          staged,
          true,
        );
    };

    /** What only the disk knows of, beside the tracks of "Two Files". */
    function addExtras(app: App) {
      const folder = app.audioPath("Author, Ada/Two Files");
      mkdirSync(join(folder, ".extras"));
      writeFileSync(join(folder, ".extras/map.txt"), "map");
      symlinkSync("../notes.txt", join(folder, ".extras/link"));
    }

    /** For each kind: makes the book, then the `n`th change of it. */
    const changes = {
      "a move": async (app: App) => {
        const { id } = (await app.addTwoFiles()).body;
        addExtras(app);
        return async (n: number) => {
          setTitle(app, id, `Title ${n}`);
          return { id, change: () => syncAudiobook(app.db, app.paths, id) };
        };
      },
      "new track names": async (app: App) => {
        const { id } = (await app.addTwoFiles()).body;
        addExtras(app);
        return async (n: number) => {
          storeFilePatterns(app.db, {
            ...defaultPatterns,
            tracks: `{author_sort}/{title}/${n} {track}`,
          });
          return { id, change: () => syncAudiobook(app.db, app.paths, id) };
        };
      },
      "a move of one file": async (app: App) => {
        const id = await addSingle(app);
        return async (n: number) => {
          app.db
            .update(book)
            .set({ sortAs: `Author ${n}` })
            .where(eq(book.id, id))
            .run();
          return { id, change: () => syncAudiobook(app.db, app.paths, id) };
        };
      },
      "a replacement": async (app: App) => {
        const { id } = (await app.addTwoFiles()).body;
        return async (n: number) => ({ id, change: await store(app, id, n) });
      },
      "a new audiobook": async (app: App) => async (n: number) => {
        const { body } = await app.call("/books", "POST", {
          title: "New",
          authors: ["Ada Author"],
          wantToRead: true,
        });
        await stagedFolder(app, n);
        // Read anew at each try, as when it is imported again.
        const change = async () => {
          const staged = await readStaged(
            app.db,
            await importEntry(app.paths, "New"),
          );
          await storeAudiobook(
            app.db,
            app.paths,
            app.clock,
            adminId(app),
            body.id,
            staged,
          );
        };
        return { id: body.id, change };
      },
    };
    const kinds = Object.keys(changes) as (keyof typeof changes)[];
    const cases = kinds.flatMap((kind) => [
      [kind, "on one disk", undefined] as const,
      [kind, "between two disks", crossDevice] as const,
    ]);

    const rowsOf = (app: App, id: string) =>
      JSON.stringify([audioRow(app, id), trackRows(app, id)]);

    /** Everything is as before, or the change is done; nothing is in between. */
    function expectWhole(
      app: App,
      id: string,
      before: { rows: string; tree: Record<string, string> },
    ) {
      const committed = rowsOf(app, id) !== before.rows;
      const tree = treeOf(app.audiobookDir);
      if (!committed) expect(tree).toEqual(before.tree);
      if (audioRow(app, id)) expectPlayable(app, id);
      expect(pendingEntries(app.db)).toEqual([]);
      expect(
        Object.keys(tree).filter((path) => /\.(moving|replaced)-/.test(path)),
      ).toEqual([]);
      return committed;
    }

    /**
     * Runs `work` until the server stops before its `n`th file operation, and
     * returns what brings back the files as they were then; undefined when it
     * was done before.
     */
    async function stopAt(
      app: App,
      n: number,
      onDisk: typeof disk.before,
      work: () => Promise<unknown>,
    ) {
      let operations = 0;
      let restore: (() => void) | undefined;
      disk.before = (...operation) => {
        operations++;
        if (operations === n) restore = stopHere(app.db, [app.audiobookDir]);
        if (operations >= n) throw new Error("Stopped");
        return onDisk?.(...operation);
      };
      await work().catch(() => {});
      disk.before = undefined;
      return restore;
    }

    it.each(cases)(
      "%s is whole after a stop, %s",
      async (kind, _, onDisk) => {
        const app = await setup();
        const next = await changes[kind](app);
        const outcomes = new Set<boolean>();
        for (let n = 1, isDone = false; !isDone; n++) {
          const { id, change } = await next(n);
          const before = {
            rows: rowsOf(app, id),
            tree: treeOf(app.audiobookDir),
          };
          const restore = await stopAt(app, n, onDisk, change);
          isDone = restore === undefined;
          restore?.();

          // The starts that follow are stopped too, each some steps later.
          for (let step = 1 + (n % 4), isUndone = false; !isUndone; step += 4) {
            const restoreAgain = await stopAt(app, step, onDisk, () =>
              recoverReplacements(app.db, app.paths),
            );
            isUndone = restoreAgain === undefined;
            restoreAgain?.();
          }

          outcomes.add(expectWhole(app, id, before));
        }
        expect([...outcomes]).toEqual([false, true]);
      },
      30_000,
    );

    it.each(cases)(
      "%s is whole after an error, %s",
      async (kind, _, onDisk) => {
        const app = await setup();
        const next = await changes[kind](app);
        const outcomes = new Set<boolean>();
        for (let n = 1, isDone = false; !isDone; n++) {
          const { id, change } = await next(n);
          const before = {
            rows: rowsOf(app, id),
            tree: treeOf(app.audiobookDir),
          };
          let operations = 0;
          disk.before = (...operation) => {
            operations++;
            if (operations === n) throw new Error("No space left");
            return onDisk?.(...operation);
          };
          const failed = await change().then(
            () => false,
            () => true,
          );
          isDone = operations < n;
          disk.before = undefined;
          // An aside that could not be deleted goes at the next start.
          if (!failed) await recoverReplacements(app.db, app.paths);

          const committed = expectWhole(app, id, before);
          expect(committed).toBe(!failed);
          outcomes.add(committed);
        }
        expect([...outcomes]).toEqual([false, true]);
      },
    );

    it.each(cases)(
      "%s can be made again when the disk is back, %s",
      async (kind, _, onDisk) => {
        const app = await setup();
        const next = await changes[kind](app);
        const audioInImport = () =>
          Object.keys(treeOf(app.audioPath("_import"))).some((path) =>
            path.endsWith(".mp3"),
          );
        for (let n = 1, isDone = false; !isDone; n++) {
          const { id, change } = await next(n);
          const before = rowsOf(app, id);
          let operations = 0;
          let mount: (() => void) | undefined;
          disk.before = (...operation) => {
            operations++;
            if (operations === n) mount = unmount(app);
            if (operations >= n) throw new Error("No disk");
            return onDisk?.(...operation);
          };
          await change().catch(() => {});
          isDone = mount === undefined;
          mount?.();
          disk.before = onDisk;
          if (rowsOf(app, id) === before) {
            if (kind === "a new audiobook" && !audioInImport()) {
              // All of it is on its way, and only a start brings it back.
              await recoverReplacements(app.db, app.paths);
            }
            await change();
          }
          disk.before = undefined;
          expect(rowsOf(app, id)).not.toBe(before);
          expectPlayable(app, id);

          const path = audioRow(app, id)?.path ?? "";
          const filesOfBook = () =>
            Object.entries(treeOf(app.audiobookDir)).filter(([name]) =>
              name.startsWith(path),
            );
          const files = filesOfBook();
          await recoverReplacements(app.db, app.paths);
          expect(filesOfBook()).toEqual(files);
          expectPlayable(app, id);
          // Of an import that went to another place the second time, an entry
          // may stay of which no file is left.
          const left = pendingEntries(app.db).filter(
            ({ entry }) =>
              kind !== "a new audiobook" ||
              entry?.moves?.some(({ to }) => existsSync(app.audioPath(to))),
          );
          expect(left).toEqual([]);
          expect(readdirSync(app.audiobookDir).join()).not.toMatch(/replaced/);
        }
      },
      30_000,
    );

    it.each(["Dune", "DUNE"])(
      "leaves alone what was imported again as %s",
      async (again) => {
        const app = await setup();
        vi.spyOn(console, "error").mockImplementation(() => {});
        app.twoFiles("Dune");
        const add = async (title: string, upload: string) =>
          app.call("/books", "POST", {
            title,
            authors: ["Ada Author"],
            upload,
          });
        const first = await app.imported("Dune");
        let mount: (() => void) | undefined;
        disk.before = () => {
          mount ??= unmount(app);
          throw new Error("No disk");
        };
        expect((await add("Dune", first)).status).toBe(500);
        mount?.();
        disk.before = undefined;
        expect(pendingEntries(app.db)).toHaveLength(1);

        const { body } = await add(again, await app.imported("Dune"));
        const path = audioRow(app, body.id)?.path ?? "";
        expect(path).toBe(`Author, Ada/${again}`);
        const files = treeOf(app.audioPath(path));

        await recoverReplacements(app.db, app.paths);
        expect(treeOf(app.audioPath(path))).toEqual(files);
        expectPlayable(app, body.id);
        if (again === "Dune") expect(pendingEntries(app.db)).toEqual([]);
      },
    );

    it.each(["Dune", "DUNE"])(
      "leaves alone what replaced a lost audiobook at the second try, named %s since",
      async (title) => {
        const app = await setup();
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { id } = (await app.addTwoFiles("Dune")).body;
        rmSync(app.audioPath("Author, Ada/Dune"), { recursive: true });
        const replaceBy = (upload: string) =>
          app.call(`/books/${id}/files`, "POST", { upload, replace: true });
        app.inImport("01 one.mp3", "First/1.mp3");
        appendFileSync(app.audioPath("_import/First/1.mp3"), "another");
        app.inImport("book.m4b", "First/2.m4b");
        writeFileSync(app.audioPath("_import/First/cover.txt"), "cover");
        const first = await app.imported("First");
        let mount: (() => void) | undefined;
        disk.before = () => {
          mount ??= unmount(app);
          throw new Error("No disk");
        };
        const failed = await replaceBy(first);
        mount?.();
        disk.before = undefined;
        expect(failed.status).toBe(500);
        expect(pendingEntries(app.db)).toHaveLength(1);

        renameSync(
          app.audioPath("_import/First"),
          app.audioPath("_import/Second"),
        );
        const replaced = await replaceBy(await app.imported("Second"));
        expect(replaced.status).toBe(201);
        await app.call(`/books/${id}`, "PATCH", { title });
        const files = treeOf(app.audioPath("Author, Ada", title));
        expect(Object.keys(files)).toHaveLength(3);

        await recoverReplacements(app.db, app.paths);
        expect(treeOf(app.audioPath("Author, Ada", title))).toEqual(files);
        expectPlayable(app, id);
        expect(pendingEntries(app.db)).toEqual([]);
      },
    );

    it("keeps the entry of another book's change when one is committed", async () => {
      const app = await setup();
      const moves = [{ from: "_import/away.mp3", to: "A/away.mp3" }];
      const entry = { root: "audiobook", target: null, moves } as const;
      const { id } = (await app.addTwoFiles("Dune")).body;
      const fileId = audioRow(app, id)?.id ?? "";
      const lost = { path: aside, from: "Author, Ada/Dune (9)" };
      recordPending(app.db, { ...entry, fileId: null, aside: null });
      recordPending(app.db, { ...entry, fileId: "another", aside: null });
      recordPending(app.db, { ...entry, fileId, aside: lost });
      recordPending(app.db, { ...entry, fileId, aside: null });

      setTitle(app, id, "Renamed");
      expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
      expect(
        pendingEntries(app.db).map(({ entry }) => [
          entry?.fileId,
          entry?.aside,
        ]),
      ).toEqual(
        expect.arrayContaining([
          [null, null],
          ["another", null],
          [fileId, lost],
        ]),
      );
      expect(pendingEntries(app.db)).toHaveLength(3);
    });

    it("puts no aside into the folder of another audiobook", async () => {
      const app = await setup();
      const id = await addSingle(app);
      await app.addTwoFiles("Dune");
      const files = treeOf(app.audioPath("Author, Ada/Dune"));
      interrupted(
        app,
        {
          fileId: audioRow(app, id)?.id ?? null,
          moves: [],
          aside: { path: aside, from: "author, ada/DUNE" },
        },
        { [`${aside}/old.mp3`]: "the only copy" },
      );
      await recoverReplacements(app.db, app.paths);
      expect(treeOf(app.audioPath("Author, Ada/Dune"))).toEqual(files);
      expect(existsSync(app.audioPath(aside, "old.mp3"))).toBe(true);
      expect(pendingEntries(app.db)).toHaveLength(1);
      expect(console.warn).toHaveBeenCalledOnce();
    });

    it("does not remove a folder in which another audiobook was stored since", async () => {
      const app = await setup();
      storeFilePatterns(app.db, {
        ...defaultPatterns,
        audiobook: "{author_sort}/{title}/{title}",
      });
      const id = await addSingle(app);
      // As a version that moved whole folders recorded it.
      recordPending(app.db, {
        root: "audiobook",
        fileId: null,
        target: "Author, Ada/Spike Book",
        aside: null,
      });
      await recoverReplacements(app.db, app.paths);
      expectPlayable(app, id);
    });

    it("keeps the only copy when a power cut took the entry", async () => {
      const app = await setup();
      const { id } = (await app.addTwoFiles()).body;
      setTitle(app, id, "Renamed");
      const restore = await stopAt(app, 2, undefined, () =>
        syncAudiobook(app.db, app.paths, id),
      );
      restore?.();
      for (const { key } of pendingEntries(app.db)) clearPending(app.db, key);
      const asides = () =>
        readdirSync(app.audiobookDir).filter((name) =>
          name.startsWith(".replaced-"),
        );
      const [aside = ""] = asides();
      const tree = treeOf(app.audiobookDir);
      expect(tree[`${aside}/01 - One.mp3`]).toBe(trackRows(app, id)[0]?.sha256);

      vi.mocked(console.warn).mockClear();
      await recoverReplacements(app.db, app.paths);
      expect(treeOf(app.audiobookDir)).toEqual(tree);
      expect(console.warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining(aside),
      );

      // Put back by hand, so that nothing needs an aside any more.
      renameSync(app.audioPath(aside), app.audioPath("Author, Ada/Two Files"));
      mkdirSync(app.audioPath(aside));
      await recoverReplacements(app.db, app.paths);
      expect(asides()).toEqual([]);
      expectPlayable(app, id);
    });

    it("leaves alone what a later change put in the same place", async () => {
      const app = await setup();
      const id = await addSingle(app);
      const [path = ""] = trackPaths(app, id);
      recordPending(app.db, {
        root: "audiobook",
        fileId: null,
        target: null,
        aside: null,
        moves: [{ from: "_import/Spike Book.m4b", to: path }],
      });
      await recoverReplacements(app.db, app.paths);
      expectPlayable(app, id);
      expect(pendingEntries(app.db)).toEqual([]);
    });

    it("leaves alone what a later change of the same audiobook moved", async () => {
      const app = await setup();
      const id = await addSingle(app);
      recordPending(app.db, {
        root: "audiobook",
        fileId: audioRow(app, id)?.id ?? null,
        target: null,
        aside: null,
        moves: [
          { from: "Author, Ada/Old.m4b", to: "Author, Ada/Spike Book.m4b" },
        ],
      });
      await recoverReplacements(app.db, app.paths);
      expectPlayable(app, id);
      expect(pendingEntries(app.db)).toEqual([]);
    });

    it("takes back a file that arrives while the others move", async () => {
      const app = await setup();
      const { id } = (await app.addTwoFiles()).body;
      const late = app.audioPath("Author, Ada/Two Files/late.txt");
      setTitle(app, id, "Renamed");
      disk.before = (operation) => {
        if (operation === "rename" && !existsSync(late)) {
          disk.before = undefined;
          writeFileSync(late, "late");
        }
      };

      await expect(syncAudiobook(app.db, app.paths, id)).rejects.toThrow(
        "late.txt",
      );
      expect(readFileSync(late, "utf8")).toBe("late");
      expectPlayable(app, id);
      expect(pendingEntries(app.db)).toEqual([]);

      expect(await syncAudiobook(app.db, app.paths, id)).toBe("moved");
      expect(
        readFileSync(app.audioPath("Author, Ada/Renamed/late.txt"), "utf8"),
      ).toBe("late");
    });

    it("replaces no file that arrives at a new name", async () => {
      const app = await setup();
      const { id } = (await app.addTwoFiles()).body;
      const taken = app.audioPath("Author, Ada/Renamed/02 - Two.mp3");
      setTitle(app, id, "Renamed");
      disk.before = (operation, _, to) => {
        if (operation === "rename" && to?.endsWith("01 - One.mp3")) {
          writeFileSync(taken, "of someone else");
          disk.before = undefined;
        }
      };

      await expect(syncAudiobook(app.db, app.paths, id)).rejects.toThrow();
      expect(readFileSync(taken, "utf8")).toBe("of someone else");
      expect(audioRow(app, id)?.path).toBe("Author, Ada/Two Files");
      expectPlayable(app, id);
    });

    it("leaves a file in the import folder that arrives there meanwhile", async () => {
      const app = await setup();
      app.twoFiles();
      mkdirSync(app.audioPath("_import/Two Files/Empty"));
      const late = app.audioPath("_import/Two Files/late.txt");
      disk.before = (operation) => {
        if (operation === "rename") writeFileSync(late, "late");
      };
      const { status, body } = await app.call("/books", "POST", {
        title: "Two Files",
        authors: ["Ada Author"],
        upload: await app.imported("Two Files"),
      });

      expect(status).toBe(201);
      expectPlayable(app, body.id);
      expect(treeOf(app.audioPath("_import"))).toEqual({
        "Two Files": "folder",
        "Two Files/late.txt": sha256(Buffer.from("late")),
      });
    });
  });

  it("leaves no pending entry after a replacement that committed or rolled back", async () => {
    const {
      db,
      paths,
      clock,
      call,
      addTwoFiles,
      twoFiles,
      inImport,
      imported,
    } = await setup();
    twoFiles("Second");
    const second = await readStaged(db, await importEntry(paths, "Second"));
    const first = await addTwoFiles("First");
    inImport("book.m4b", "Spike Book.m4b");
    const spike = await call("/books", "POST", {
      title: "Spike Book",
      authors: ["Someone Else"],
      upload: await imported("Spike Book.m4b"),
    });
    const userId = db.select({ id: user.id }).from(user).get()?.id ?? "";
    await expect(
      storeAudiobook(db, paths, clock, userId, spike.body.id, second, true),
    ).rejects.toMatchObject({ code: "duplicate_file" });
    expect(pendingEntries(db)).toEqual([]);
    await storeAudiobook(db, paths, clock, userId, first.body.id, second, true);
    expect(pendingEntries(db)).toEqual([]);
    expect(
      readdirSync(paths.audiobookDir).filter((name) =>
        name.startsWith(".replaced-"),
      ),
    ).toEqual([]);
  });

  it("deletes asides of committed replacements and partial copies, and keeps other folders", async () => {
    const { db, paths, audioPath } = await setup();
    const asideA = audioPath(".replaced-11111111-1111-4111-8111-111111111111");
    const asideB = audioPath(".replaced-22222222-2222-4222-8222-222222222222");
    const movingTop = audioPath(".moving-33333333-3333-4333-8333-333333333333");
    const movingAuthor = audioPath(
      "Author, Ada",
      ".moving-44444444-4444-4444-8444-444444444444",
    );
    const movingBook = audioPath(
      "Author, Ada",
      "Kept Book",
      ".moving-55555555-5555-4555-8555-555555555555",
    );
    const notOurs = audioPath(".replaced-by-hand");
    const bookDir = audioPath("Author, Ada", "Kept Book");
    const importDir = audioPath("_import", "Pending");
    const uploadsDir = audioPath("_uploads", "active");
    for (const dir of [
      asideA,
      asideB,
      movingTop,
      movingAuthor,
      movingBook,
      notOurs,
      bookDir,
      importDir,
      uploadsDir,
    ]) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "file.mp3"), "audio");
    }

    await recoverReplacements(db, paths);

    for (const gone of [asideA, asideB, movingTop, movingAuthor, movingBook]) {
      expect(existsSync(gone)).toBe(false);
    }
    for (const kept of [notOurs, bookDir, importDir, uploadsDir]) {
      expect(existsSync(join(kept, "file.mp3"))).toBe(true);
    }
  });

  it("removes the folders that a stop left empty, and no others", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "hootshelf-test-"));
    const app = await setup(
      createTestApp({ AUDIOBOOK_DIR: dataDir }, { dataDir }),
    );
    const { audioPath, ebookDir, paths } = app;
    await addSingle(app, { title: "Dune" });
    const gone = [
      "Author, Ada/Dune",
      "Author, Ada/$100",
      "Gone, Lee/Title/CD 1",
      "Top",
    ];
    const kept = [
      "_import/Empty",
      "_uploads/empty",
      "lost+found",
      "#recycle",
      "Syncthing/.stfolder",
    ];
    for (const folder of [...gone, ...kept]) {
      mkdirSync(audioPath(folder), { recursive: true });
    }
    writeFileSync(audioPath("Gone, Lee/Title/.DS_Store"), "system");
    mkdirSync(audioPath("Top/@eaDir"));
    writeFileSync(audioPath("Top/@eaDir/SYNO"), "system");
    symlinkSync("nowhere", audioPath("Author, Ada/link"));

    await recoverReplacements(app.db, paths);

    expect(readdirSync(audioPath("Author, Ada")).sort()).toEqual([
      "Dune.m4b",
      "link",
    ]);
    expect(existsSync(audioPath("Gone, Lee"))).toBe(false);
    expect(existsSync(audioPath("Top"))).toBe(false);
    for (const folder of kept) {
      expect(existsSync(audioPath(folder))).toBe(true);
    }
    // A folder of its own inside this one.
    expect(existsSync(ebookDir)).toBe(true);
  });

  it("keeps the empty folder of a book whose files are away", async () => {
    const app = await setup();
    await app.addTwoFiles();
    const folder = app.audioPath("Author, Ada/Two Files");
    rmSync(folder, { recursive: true });
    mkdirSync(folder);

    await recoverReplacements(app.db, app.paths);

    expect(existsSync(folder)).toBe(true);
  });

  it("cleans up around a folder that it may not enter", async () => {
    const { db, paths, audioPath, ebookDir } = await setup();
    mkdirSync(audioPath("Closed"), { recursive: true, mode: 0o000 });
    mkdirSync(audioPath("Empty"));
    mkdirSync(join(ebookDir, "Empty"), { recursive: true });

    await recoverReplacements(db, paths).finally(() =>
      chmodSync(audioPath("Closed"), 0o755),
    );

    expect(existsSync(audioPath("Closed"))).toBe(true);
    expect(existsSync(audioPath("Empty"))).toBe(false);
    expect(existsSync(join(ebookDir, "Empty"))).toBe(false);
  });

  it("removes no folder when none is there", async () => {
    const { db, paths } = await setup();
    rmSync(paths.audiobookDir, { recursive: true });
    rmSync(paths.ebookDir, { recursive: true });
    await recoverReplacements(db, paths);
    expect(existsSync(paths.audiobookDir)).toBe(false);

    mkdirSync(paths.audiobookDir);
    await recoverReplacements(db, paths);
    expect(existsSync(paths.audiobookDir)).toBe(true);
  });
});
