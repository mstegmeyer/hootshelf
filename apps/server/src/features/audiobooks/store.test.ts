import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { audioChapter, audioTrack, bookFile, user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { stopBeforeCommit } from "../../test/stop.ts";
import { movePath } from "../files/move.ts";
import { pendingEntries, recoverReplacements } from "../files/replacements.ts";
import { createUpload, openUpload } from "../uploads/service.ts";
import { importEntry, readStaged, type Staged } from "./staged.ts";
import { storeAudiobook } from "./store.ts";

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

async function setup() {
  const app = createTestApp();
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
    expect(existsSync(audioPath("Author, Ada/Two Files/01 one.mp3"))).toBe(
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
      [0, "Author, Ada/Two Files/01 one.mp3", "One"],
      [1, "Author, Ada/Two Files/02 two.mp3", "Two"],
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

  it("gives a single file its own folder", async () => {
    const { call, inImport, audioPath, imported } = await setup();
    inImport("book.m4b", "Spike Book.m4b");
    const { body } = await call("/books", "POST", {
      title: "Spike Book",
      authors: ["Ada Author"],
      upload: await imported("Spike Book.m4b"),
    });
    expect(body.files[0]?.path).toBe("Author, Ada/Spike Book");
    expect(existsSync(audioPath("Author, Ada/Spike Book/Spike Book.m4b"))).toBe(
      true,
    );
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
    expect(existsSync(audioPath("Author, Ada/Two Files/01 one.mp3"))).toBe(
      false,
    );
    expect(
      existsSync(
        audioPath(replaced.body.files[0]?.path ?? "", "Spike Book.m4b"),
      ),
    ).toBe(true);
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
    const path = replaced.body.files[0]?.path ?? "";
    expect(existsSync(audioPath(path, "Spike Book.m4b"))).toBe(true);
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
      const kept = added.body.files[0]?.path ?? "";
      expect(existsSync(audioPath(kept, "Spike Book.m4b"))).toBe(true);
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
    expect(existsSync(audioPath("Author, Ada/Renamed/01 one.mp3"))).toBe(true);
    expect(existsSync(audioPath("Author, Ada/Two Files"))).toBe(false);
    expect(
      db
        .select()
        .from(audioTrack)
        .orderBy(audioTrack.position)
        .all()
        .map((t) => t.path),
    ).toEqual([
      "Author, Ada/Renamed/01 one.mp3",
      "Author, Ada/Renamed/02 two.mp3",
    ]);
  });

  it("moves the folder although a track file is missing", async () => {
    const { call, addTwoFiles, audioPath } = await setup();
    const { body } = await addTwoFiles();
    rmSync(audioPath("Author, Ada/Two Files/02 two.mp3"));
    const renamed = await call(`/books/${body.id}`, "PATCH", {
      title: "Renamed",
    });
    expect(renamed.body.files[0]).toMatchObject({
      path: "Author, Ada/Renamed",
      missing: true,
      tracks: 2,
    });
    expect(existsSync(audioPath("Author, Ada/Renamed/01 one.mp3"))).toBe(true);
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
    expect(existsSync(audioPath("Author, Ada/Two Files/01 one.mp3"))).toBe(
      true,
    );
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
    expect(readdirSync(audioPath("Author, Ada/First"))).toEqual([
      "Spike Book.m4b",
    ]);
    expect(pendingEntries(db)).toHaveLength(1);

    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(db, paths);

    expect(asides()).toEqual([]);
    expect(pendingEntries(db)).toEqual([]);
    expect(readdirSync(audioPath("Author, Ada/First")).sort()).toEqual([
      "01 one.mp3",
      "02 two.mp3",
      "notes.txt",
    ]);
    const after = await call(`/books/${first.body.id}`);
    expect(after.body.files[0]).toMatchObject({
      id: fileId,
      path: "Author, Ada/First",
      missing: false,
      tracks: 2,
    });
    for (const [position, name] of ["01 one.mp3", "02 two.mp3"].entries()) {
      const res = await app.request(
        `/api/v1/files/${fileId}/tracks/${position}`,
        { token: app.token },
      );
      expect(res.status).toBe(200);
      expect(Buffer.from(await res.arrayBuffer())).toEqual(
        readFileSync(audioPath("Author, Ada/First", name)),
      );
    }
  });

  /** Stores `staged` as a new book's audiobook, stopped before the commit, then recovers. */
  async function stoppedAdd(
    app: Awaited<ReturnType<typeof setup>>,
    staged: Staged,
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
    expect(existsSync(app.audioPath("Author, Ada/Stopped"))).toBe(true);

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

    await stoppedAdd(app, staged);

    expect(readFileSync(file)).toEqual(before);
    expect(readdirSync(audioPath("_import"))).toEqual(["Spike Book.m4b"]);
  });

  it("moves an audiobook back whose move stopped before the commit", async () => {
    const { db, paths, call, addTwoFiles, audioPath, request, token } =
      await setup();
    const { body } = await addTwoFiles();
    const stop = stopBeforeCommit(db, [paths.audiobookDir]);
    const renamed = await call(`/books/${body.id}`, "PATCH", {
      title: "Renamed",
    });
    expect(renamed.status).toBe(500);
    stop.restore();
    expect(existsSync(audioPath("Author, Ada/Renamed/01 one.mp3"))).toBe(true);

    vi.spyOn(console, "log").mockImplementation(() => {});
    await recoverReplacements(db, paths);

    expect(existsSync(audioPath("Author, Ada/Two Files/01 one.mp3"))).toBe(
      true,
    );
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
});
