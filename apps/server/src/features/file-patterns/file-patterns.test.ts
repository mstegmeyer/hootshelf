import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  defaultPatterns,
  type FilePatterns,
  patternLayouts,
} from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import { audioTrack, bookFile } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { bareBook } from "../../test/books.ts";
import { nameCheckSettled } from "../files/check-names.ts";
import { inTurn } from "../files/turns.ts";
import { getFilePatterns } from "./service.ts";

const series = patternLayouts.find((layout) => layout.id === "series")
  ?.patterns as FilePatterns;

const inPlace = "Herbert, Frank/Dune.epub";
const inSeries = "Herbert, Frank/Saga/01 - Dune.epub";

async function setup(env: Record<string, string> = {}) {
  const app = createTestApp(env);
  const token = await app.setupAdmin();
  const { db, ebookDir, request } = app;
  /** A book with its e-book where the default patterns put it. */
  const addEbook = (title: string, seriesName?: string) => {
    const bookId = bareBook(db, {
      title,
      authors: ["Frank Herbert"],
      seriesName,
      seriesPosition: seriesName ? 1 : undefined,
    });
    const path = `Herbert, Frank/${title}.epub`;
    mkdirSync(dirname(join(ebookDir, path)), { recursive: true });
    writeFileSync(join(ebookDir, path), path);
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
    return bookId;
  };
  const paths = () =>
    db
      .select()
      .from(bookFile)
      .all()
      .map((row) => row.path);
  const get = () => request("/api/v1/file-patterns", { token });
  const save = (body: unknown) =>
    request("/api/v1/file-patterns", { method: "PUT", token, body });
  const preview = (body: unknown) =>
    request("/api/v1/file-patterns/moves", { method: "POST", token, body });
  return { ...app, token, addEbook, paths, get, save, preview };
}

describe("reading the patterns", () => {
  it("answers with the default without a setting", async () => {
    const { get } = await setup();

    const res = await get();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      patterns: defaultPatterns,
      moving: null,
      notMoved: 0,
    });
  });
});

describe("saving patterns", () => {
  it("stores them and moves the files", async () => {
    const { db, ebookDir, addEbook, paths, get, save } = await setup();
    addEbook("Dune", "Saga");

    const res = await save(series);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      patterns: series,
      moving: { done: 0, total: 0 },
      notMoved: 0,
    });
    await nameCheckSettled(db);
    expect(paths()).toEqual([inSeries]);
    expect(existsSync(join(ebookDir, inSeries))).toBe(true);
    expect(await (await get()).json()).toEqual({
      patterns: series,
      moving: null,
      notMoved: 0,
    });
  });

  it("starts nothing for the stored patterns", async () => {
    const { addEbook, save } = await setup();
    addEbook("Dune", "Saga");

    const res = await save(defaultPatterns);

    expect(res.status).toBe(200);
    expect((await res.json()).moving).toBeNull();
  });

  it("tries again when files are left out of place", async () => {
    const { db, ebookDir, addEbook, paths, save } = await setup();
    addEbook("Dune", "Saga");
    const away = join(ebookDir, "away.epub");
    renameSync(join(ebookDir, inPlace), away);
    await save(series);
    await nameCheckSettled(db);
    renameSync(away, join(ebookDir, inPlace));

    const res = await save(series);

    expect(await res.json()).toMatchObject({
      moving: { done: 0, total: 0 },
      notMoved: 1,
    });
    await nameCheckSettled(db);
    expect(paths()).toEqual([inSeries]);
  });

  it("is refused while files are moving", async () => {
    const { db, addEbook, save } = await setup();
    const id = addEbook("Dune", "Saga");
    // The run cannot get past the book while something else has its turn.
    let release = () => {};
    const busy = inTurn(
      id,
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    await save(series);

    const res = await save(defaultPatterns);

    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("files_moving");
    expect(getFilePatterns(db)).toEqual(series);
    release();
    await busy;
    await nameCheckSettled(db);
  });

  it("is locked in the demo", async () => {
    const { db, save, preview } = await setup({ DEMO: "on" });

    const res = await save(series);

    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("demo_locked");
    expect(getFilePatterns(db)).toEqual(defaultPatterns);
    expect((await preview(series)).status).toBe(200);
  });
});

describe("what patterns would move", () => {
  it("counts the files that really move, names one and changes nothing", async () => {
    const { db, ebookDir, addEbook, paths, preview } = await setup();
    addEbook("Alpha");
    addEbook("Dune", "Saga");
    addEbook("Gone", "Saga");
    renameSync(
      join(ebookDir, "Herbert, Frank/Gone.epub"),
      join(ebookDir, "away.epub"),
    );
    const before = paths();

    const res = await preview(series);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ebooks: 1,
      audiobooks: 0,
      example: { from: inPlace, to: inSeries },
    });
    expect(paths()).toEqual(before);
    expect(existsSync(join(ebookDir, inPlace))).toBe(true);
    expect(getFilePatterns(db)).toEqual(defaultPatterns);
  });

  it("counts audiobooks apart", async () => {
    const { db, audiobookDir, addEbook, preview } = await setup();
    const bookId = addEbook("Dune");
    const path = "Herbert, Frank/Dune.mp3";
    mkdirSync(dirname(join(audiobookDir, path)), { recursive: true });
    writeFileSync(join(audiobookDir, path), path);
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
    db.insert(audioTrack)
      .values({
        fileId: id,
        position: 0,
        path,
        size: 1,
        duration: 1,
        sha256: path,
        title: "Dune",
      })
      .run();

    const res = await preview({ ...series, audiobook: "{title}" });

    expect(await res.json()).toEqual({
      ebooks: 0,
      audiobooks: 1,
      example: { from: path, to: "Dune.mp3" },
    });
  });

  it("has no example when nothing moves", async () => {
    const { addEbook, preview } = await setup();
    addEbook("Alpha");

    const res = await preview(series);

    expect(await res.json()).toEqual({
      ebooks: 0,
      audiobooks: 0,
      example: null,
    });
  });
});

describe("the rules", () => {
  it.each(["save", "preview"] as const)(
    "refuses a pattern that breaks them on %s",
    async (action) => {
      const app = await setup();

      const res = await app[action]({ ...defaultPatterns, ebook: "{author}" });

      expect(res.status).toBe(400);
      expect((await res.json()).error).toEqual({
        code: "invalid_pattern",
        message: "ebook: noTitle",
      });
      expect(getFilePatterns(app.db)).toEqual(defaultPatterns);
    },
  );

  it("are for admins only", async () => {
    const { request, token, signIn } = await setup();
    await request("/api/v1/users", {
      method: "POST",
      token,
      body: {
        name: "Member",
        email: "member@example.com",
        password: "password123",
      },
    });
    const member = await signIn("member@example.com", "password123");

    for (const [method, path] of [
      ["GET", "/api/v1/file-patterns"],
      ["PUT", "/api/v1/file-patterns"],
      ["POST", "/api/v1/file-patterns/moves"],
    ] as const) {
      const res = await request(path, {
        method,
        token: member.token ?? undefined,
        body: method === "GET" ? undefined : series,
      });
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("forbidden");
    }
  });
});
