import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import {
  copyFixture,
  copyWithPicture,
  copyWithToneTags,
} from "../../test/audio.ts";
import { image } from "../../test/epub.ts";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const get = (path: string, method = "GET") =>
    app.request(`/api/v1${path}`, { method, token });
  const putIn = (fixture: string, to: string) =>
    copyFixture(fixture, join(app.audiobookDir, "_import", to));
  const start = (name: string) =>
    app.request("/api/v1/uploads", {
      method: "POST",
      token,
      body: { import: name },
    });
  const startImport = (name: string) =>
    app.startUpload(token, { import: name });
  return { ...app, token, get, putIn, start, startImport };
}

describe("the import folder", () => {
  it("lists nothing when empty or missing", async () => {
    const { get } = await setup();
    const res = await get("/uploads/import");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [] });
  });

  it("lists folders and single files that hold audio", async () => {
    const { get, putIn } = await setup();
    putIn("01 one.mp3", "Two Files/01 one.mp3");
    putIn("02 two.mp3", "Two Files/02 two.mp3");
    putIn("book.m4b", "Spike Book.m4b");
    putIn("book.m4b", ".hidden/x.mp3");
    putIn("book.m4b", "Empty Handed/readme.txt");
    const { items } = (await (await get("/uploads/import")).json()) as {
      items: { name: string; files: number; size: number; duration: number }[];
    };
    expect(items.map((i) => [i.name, i.files])).toEqual([
      ["Spike Book.m4b", 1],
      ["Two Files", 2],
    ]);
    const two = items.find((i) => i.name === "Two Files");
    expect(two?.size).toBeGreaterThan(0);
    expect(two?.duration).toBeGreaterThan(5000);
  });

  it("starts an upload of an entry, which holds its audio files", async () => {
    const { get, putIn, startImport } = await setup();
    putIn("01 one.mp3", "Two Files/01 one.mp3");
    putIn("02 two.mp3", "Two Files/02 two.mp3");
    putIn("02 two.mp3", "Two Files/notes.txt");
    const id = await startImport("Two Files");
    const res = await get(`/uploads/${id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id,
      files: [
        { name: "01 one.mp3", complete: true },
        { name: "02 two.mp3", complete: true },
      ],
      contents: {
        kind: "audiobook",
        name: "Two Files",
        candidate: { title: "Two Files", authors: ["Ada Author"] },
        tracks: 2,
        chapters: 2,
        coverUrl: null,
      },
    });
  });

  it("cuts the texts of an entry's tags to what a book takes", async () => {
    const { audiobookDir, get, startImport } = await setup();
    copyWithToneTags(
      "book.m4b",
      join(audiobookDir, "_import", "Long.m4b"),
      {},
      { "©alb": "a".repeat(5000), "©ART": "n".repeat(5000) },
    );
    const id = await startImport("Long.m4b");
    expect(await (await get(`/uploads/${id}`)).json()).toMatchObject({
      contents: {
        candidate: { title: "a".repeat(500), authors: ["n".repeat(200)] },
      },
    });
  });

  it("stores an import entry as it is on disk after a file was added", async () => {
    const { get, putIn, startImport, request, token } = await setup();
    putIn("01 one.mp3", "Growing/01 one.mp3");
    const id = await startImport("Growing");
    const before = await (await get(`/uploads/${id}`)).json();
    expect(before.contents.tracks).toBe(1);
    putIn("02 two.mp3", "Growing/02 two.mp3");
    const after = await (await get(`/uploads/${id}`)).json();
    expect(after.contents.tracks).toBe(2);
    const res = await request("/api/v1/books", {
      method: "POST",
      token,
      body: { title: "Growing", upload: id },
    });
    expect(res.status).toBe(201);
    const book = await res.json();
    const audio = book.files.find(
      (f: { format: string }) => f.format === "audio",
    );
    expect(audio.tracks).toBe(2);
  });

  it("serves the embedded cover", async () => {
    const { get, putIn, startImport } = await setup();
    putIn("cover.m4b", "cover.m4b");
    const id = await startImport("cover.m4b");
    const { contents } = (await (await get(`/uploads/${id}`)).json()) as {
      contents: { coverUrl: string };
    };
    expect(contents.coverUrl).toBe(`/api/v1/uploads/${id}/cover`);
    const cover = await get(contents.coverUrl.replace("/api/v1", ""));
    expect(cover.status).toBe(200);
    expect(cover.headers.get("content-type")).toMatch(/^image\//);
    expect(cover.headers.get("cache-control")).toBe("private, max-age=86400");
  });

  it("serves an embedded picture as what its bytes are", async () => {
    const { audiobookDir, get, startImport } = await setup();
    copyWithPicture("01 one.mp3", join(audiobookDir, "_import", "Tagged.mp3"), {
      type: "text/html",
      data: await image("png"),
    });
    const id = await startImport("Tagged.mp3");
    const cover = await get(`/uploads/${id}/cover`);
    expect(cover.status).toBe(200);
    expect(cover.headers.get("content-type")).toBe("image/png");
    expect(cover.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("refuses to serve a cover that is no image", async () => {
    const { audiobookDir, get, putIn, startImport } = await setup();
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    copyWithPicture("01 one.mp3", join(audiobookDir, "_import", "Svg.mp3"), {
      type: "image/svg+xml",
      data: svg,
    });
    putIn("01 one.mp3", "Html/01 one.mp3");
    putIn("02 two.mp3", "Html/02 two.mp3");
    writeFileSync(
      join(audiobookDir, "_import", "Html", "cover.jpg"),
      "<!doctype html><script>alert(1)</script>",
    );
    for (const name of ["Svg.mp3", "Html"]) {
      const id = await startImport(name);
      const cover = await get(`/uploads/${id}/cover`);
      expect(cover.status, name).toBe(400);
      expect(await cover.json()).toMatchObject({
        error: { code: "invalid_image" },
      });
    }
  });

  it("has no cover to serve for a file without one", async () => {
    const { get, putIn, startImport } = await setup();
    putIn("book.m4b", "book.m4b");
    const id = await startImport("book.m4b");
    expect((await get(`/uploads/${id}/cover`)).status).toBe(404);
  });

  it("answers 404 for a name outside the import folder or unknown", async () => {
    const { start, putIn, audiobookDir } = await setup();
    putIn("book.m4b", "book.m4b");
    copyFixture("book.m4b", join(audiobookDir, "outside.m4b"));
    for (const name of ["../outside.m4b", "..", "a/b", "missing.m4b"]) {
      expect((await start(name)).status).toBe(404);
    }
  });

  it("answers 404 for an upload that does not exist", async () => {
    const { get } = await setup();
    for (const id of ["made-up", "00000000-0000-4000-8000-000000000000"]) {
      expect((await get(`/uploads/${id}`)).status).toBe(404);
      expect((await get(`/uploads/${id}/cover`)).status).toBe(404);
    }
    expect((await get("/uploads/made-up", "DELETE")).status).toBe(404);
  });

  it("takes no files", async () => {
    const { request, token, putIn, startImport } = await setup();
    putIn("book.m4b", "book.m4b");
    const id = await startImport("book.m4b");
    const res = await request(
      `/api/v1/uploads/${id}/files?name=a.mp3&offset=0&total=1`,
      { method: "PUT", token, body: "x" },
    );
    expect(res.status).toBe(400);
  });

  it("leaves the entry in place on discard", async () => {
    const { get, putIn, startImport } = await setup();
    putIn("book.m4b", "book.m4b");
    const id = await startImport("book.m4b");
    expect((await get(`/uploads/${id}`, "DELETE")).status).toBe(204);
    expect((await get(`/uploads/${id}`)).status).toBe(404);
    expect(
      ((await (await get("/uploads/import")).json()) as { items: unknown[] })
        .items,
    ).toHaveLength(1);
  });
});
