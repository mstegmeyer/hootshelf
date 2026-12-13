import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";

const idOf = (name: string) =>
  `import.${Buffer.from(name).toString("base64url")}`;

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const get = (path: string, method = "GET") =>
    app.request(`/api/v1${path}`, { method, token });
  const putIn = (fixture: string, to: string) =>
    copyFixture(fixture, join(app.audiobookDir, "_import", to));
  return { ...app, token, get, putIn };
}

describe("the import folder", () => {
  it("lists nothing when empty or missing", async () => {
    const { get } = await setup();
    const res = await get("/audiobooks/import");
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
    const { items } = (await (await get("/audiobooks/import")).json()) as {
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

  it("describes a folder", async () => {
    const { get, putIn } = await setup();
    putIn("01 one.mp3", "Two Files/01 one.mp3");
    putIn("02 two.mp3", "Two Files/02 two.mp3");
    putIn("02 two.mp3", "Two Files/notes.txt");
    const res = await get(`/audiobooks/staged/${idOf("Two Files")}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      name: "Two Files",
      candidate: { title: "Two Files", authors: ["Ada Author"] },
      tracks: 2,
      chapters: 2,
      coverUrl: null,
    });
  });

  it("serves the embedded cover", async () => {
    const { get, putIn } = await setup();
    putIn("cover.m4b", "cover.m4b");
    const detail = (await (
      await get(`/audiobooks/staged/${idOf("cover.m4b")}`)
    ).json()) as { coverUrl: string };
    expect(detail.coverUrl).toBe(
      `/api/v1/audiobooks/staged/${idOf("cover.m4b")}/cover`,
    );
    const cover = await get(detail.coverUrl.replace("/api/v1", ""));
    expect(cover.status).toBe(200);
    expect(cover.headers.get("content-type")).toMatch(/^image\//);
    expect(cover.headers.get("cache-control")).toBe("private, max-age=86400");
  });

  it("has no cover to serve for a file without one", async () => {
    const { get, putIn } = await setup();
    putIn("book.m4b", "book.m4b");
    const res = await get(`/audiobooks/staged/${idOf("book.m4b")}/cover`);
    expect(res.status).toBe(404);
  });

  it("answers 404 for an id outside the import folder or unknown", async () => {
    const { get } = await setup();
    for (const id of [idOf("../x"), "made-up"]) {
      expect((await get(`/audiobooks/staged/${id}`)).status).toBe(404);
      expect((await get(`/audiobooks/staged/${id}/cover`)).status).toBe(404);
      expect((await get(`/audiobooks/staged/${id}`, "DELETE")).status).toBe(
        404,
      );
    }
  });

  it("leaves the entry in place on discard", async () => {
    const { get, putIn } = await setup();
    putIn("book.m4b", "book.m4b");
    expect(
      (await get(`/audiobooks/staged/${idOf("book.m4b")}`, "DELETE")).status,
    ).toBe(204);
    expect(
      ((await (await get("/audiobooks/import")).json()) as { items: unknown[] })
        .items,
    ).toHaveLength(1);
  });
});
