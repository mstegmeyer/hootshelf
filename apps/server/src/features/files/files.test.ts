import { readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { audioTrack } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { buildPdf } from "../../test/epub.ts";
import { audiobookTurn } from "../audiobooks/store.ts";
import { byteRange } from "./serve.ts";
import { inTurn } from "./turns.ts";

describe("byteRange", () => {
  it.each([
    [undefined, 1000, "all"],
    ["bytes=0-99", 1000, { start: 0, end: 99 }],
    ["bytes=1000-", 2000, { start: 1000, end: 1999 }],
    ["bytes=-500", 2000, { start: 1500, end: 1999 }],
    ["bytes=0-5000", 2000, { start: 0, end: 1999 }],
    ["bytes=2000-", 2000, "unsatisfiable"],
    ["bytes=5-2", 2000, "unsatisfiable"],
    ["bytes=0-1,5-6", 2000, "all"],
    ["items=0-1", 2000, "all"],
  ])("%s of %i", (header, size, expected) => {
    expect(byteRange(header, size)).toEqual(expected);
  });
});

async function stored() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const name = "Two Files";
  copyFixture(
    "01 one.mp3",
    join(app.audiobookDir, "_import", name, "01 one.mp3"),
  );
  copyFixture(
    "02 two.mp3",
    join(app.audiobookDir, "_import", name, "02 two.mp3"),
  );
  const added = await app.request("/api/v1/books", {
    method: "POST",
    token,
    body: {
      title: name,
      authors: ["Ada Author"],
      upload: await app.startUpload(token, { import: name }),
    },
  });
  const book = (await added.json()) as { id: string; files: { id: string }[] };
  const fileId = book.files[0]?.id as string;
  const get = (path: string, headers: Record<string, string> = {}) =>
    app.request(`/api/v1/files/${fileId}${path}`, { token, headers });
  const onDisk = (track: string) =>
    readFileSync(join(app.audiobookDir, "Author, Ada", name, track));
  return { ...app, get, fileId, bookId: book.id, onDisk };
}

describe("audiobook detail", () => {
  it("lists tracks and chapters", async () => {
    const { get, fileId, bookId } = await stored();
    const res = await get("/tracks");
    expect(res.status).toBe(200);
    const detail = (await res.json()) as {
      duration: number;
      tracks: { duration: number; url: string }[];
    };
    expect(detail).toMatchObject({
      fileId,
      bookId,
      tracks: [
        {
          position: 0,
          title: "One",
          url: `/api/v1/files/${fileId}/tracks/0`,
        },
        {
          position: 1,
          title: "Two",
          url: `/api/v1/files/${fileId}/tracks/1`,
        },
      ],
      chapters: [
        { position: 0, title: "One", start: 0 },
        { position: 1, title: "Two" },
      ],
    });
    expect(detail.duration).toBe(
      detail.tracks.reduce((sum, t) => sum + t.duration, 0),
    );
  });

  it("is missing without its tracks, although its folder is there", async () => {
    const { get, audiobookDir } = await stored();
    const folder = join(audiobookDir, "Author, Ada/Two Files");
    const isMissing = async () =>
      ((await (await get("/info")).json()) as { missing: boolean }).missing;
    expect(await isMissing()).toBe(false);

    for (const track of readdirSync(folder)) rmSync(join(folder, track));
    expect(await isMissing()).toBe(true);
  });

  it("is 404 for an unknown file", async () => {
    const { get } = await stored();
    const app = createTestApp();
    const token = await app.setupAdmin();
    const res = await app.request("/api/v1/files/nope/tracks", { token });
    expect(res.status).toBe(404);
    expect((await get("/tracks")).status).toBe(200);
  });
});

describe("audiobook tracks", () => {
  it("streams a whole track", async () => {
    const { get, onDisk } = await stored();
    const res = await get("/tracks/0");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(res.status).toBe(200);
    expect(bytes.equals(onDisk("01 - One.mp3"))).toBe(true);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("content-length")).toBe(String(bytes.length));
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
    expect(res.headers.get("etag")).toMatch(/^"[0-9a-f]{64}"$/);
    expect(res.headers.get("content-disposition")).toBeNull();
  });

  it("answers a range", async () => {
    const { get, onDisk } = await stored();
    const whole = onDisk("01 - One.mp3");
    const res = await get("/tracks/0", { range: "bytes=10-19" });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(
      `bytes 10-19/${whole.length}`,
    );
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.length).toBe(10);
    expect(bytes.equals(whole.subarray(10, 20))).toBe(true);
  });

  it("answers a suffix range and an open range", async () => {
    const { get, onDisk } = await stored();
    const whole = onDisk("01 - One.mp3");
    const tail = await get("/tracks/0", { range: "bytes=-500" });
    expect(tail.status).toBe(206);
    expect(
      Buffer.from(await tail.arrayBuffer()).equals(whole.subarray(-500)),
    ).toBe(true);
    const open = await get("/tracks/0", { range: "bytes=1000-" });
    expect(open.status).toBe(206);
    expect(
      Buffer.from(await open.arrayBuffer()).equals(whole.subarray(1000)),
    ).toBe(true);
  });

  it("refuses a range beyond the end", async () => {
    const { get, onDisk } = await stored();
    const size = onDisk("01 - One.mp3").length;
    const res = await get("/tracks/0", { range: `bytes=${size}-` });
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe(`bytes */${size}`);
  });

  it("waits for a move before sending a track", async () => {
    const { get, bookId, onDisk, db, audiobookDir } = await stored();
    const folder = join(audiobookDir, "Author, Ada", "Two Files");
    const bytes = onDisk("01 - One.mp3");
    const moved = Promise.withResolvers<void>();
    const moving = inTurn(audiobookTurn(bookId), () => moved.promise);
    let answered = false;
    const sending = Promise.resolve(get("/tracks/0")).finally(() => {
      answered = true;
    });
    await setTimeout(50);
    expect(answered).toBe(false);

    renameSync(join(folder, "01 - One.mp3"), join(folder, "new.mp3"));
    renameSync(join(folder, "02 - Two.mp3"), join(folder, "01 - One.mp3"));
    db.update(audioTrack)
      .set({ path: "Author, Ada/Two Files/new.mp3" })
      .where(eq(audioTrack.position, 0))
      .run();
    moved.resolve();
    await moving;

    const res = await sending;
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
  });

  it("is 404 for an unknown position", async () => {
    const { get } = await stored();
    expect((await get("/tracks/9")).status).toBe(404);
  });
});

describe("e-book files", () => {
  async function ebook() {
    const app = createTestApp();
    const token = await app.setupAdmin();
    const pdf = buildPdf("a scan");
    const upload = await app.upload(token, [{ name: "Scan.pdf", bytes: pdf }]);
    const added = await app.request("/api/v1/books", {
      method: "POST",
      token,
      body: { title: "Scan", upload },
    });
    const book = (await added.json()) as {
      files: { id: string; url: string }[];
    };
    const file = book.files[0] as { id: string; url: string };
    const get = (headers: Record<string, string> = {}) =>
      app.request(file.url, { token, headers });
    return { ...app, token, pdf, file, get };
  }

  it("downloads whole with its ETag, and in ranges", async () => {
    const { get, pdf } = await ebook();
    const whole = await get();
    expect(whole.status).toBe(200);
    expect(whole.headers.get("content-type")).toBe("application/pdf");
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    expect(
      Buffer.from(await whole.arrayBuffer()).equals(Buffer.from(pdf)),
    ).toBe(true);
    const range = await get({ range: "bytes=0-4" });
    expect(range.status).toBe(206);
    expect(await range.text()).toBe("%PDF-");
  });

  it("answers 304 to its ETag and the whole file to an old If-Range", async () => {
    const { get } = await ebook();
    const etag = (await get()).headers.get("etag") as string;
    expect((await get({ "if-none-match": etag })).status).toBe(304);
    expect((await get({ "if-none-match": `W/${etag}` })).status).toBe(304);
    expect((await get({ "if-none-match": '"other"' })).status).toBe(200);
    const fresh = await get({ range: "bytes=0-4", "if-range": etag });
    expect(fresh.status).toBe(206);
    const stale = await get({ range: "bytes=0-4", "if-range": '"other"' });
    expect(stale.status).toBe(200);
  });

  it("has no tracks", async () => {
    const { request, token, file } = await ebook();
    const res = await request(`/api/v1/files/${file.id}/tracks`, { token });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: "not_audiobook" },
    });
  });

  it("is 404 when the file is gone from disk, and for an unknown id", async () => {
    const { get, request, token, ebookDir } = await ebook();
    rmSync(join(ebookDir, "Unknown author"), { recursive: true });
    expect((await get()).status).toBe(404);
    expect((await request("/api/v1/files/nope", { token })).status).toBe(404);
  });

  it("answers 416 for a suffix range on a 0-byte file", async () => {
    const { get, ebookDir } = await ebook();
    const { readdirSync, writeFileSync } = await import("node:fs");
    const authorDir = join(ebookDir, "Unknown author");
    const [stored] = readdirSync(authorDir);
    writeFileSync(join(authorDir, stored as string), "");
    const res = await get({ range: "bytes=-10" });
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */0");
  });

  it("returns file metadata from /info and 404 for unknown ids", async () => {
    const { request, token, file } = await ebook();
    const res = await request(`/api/v1/files/${file.id}/info`, { token });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: file.id,
      format: "pdf",
      isProtected: false,
      missing: false,
      url: `/api/v1/files/${file.id}`,
      title: "Scan",
    });
    expect((await request("/api/v1/files/nope/info", { token })).status).toBe(
      404,
    );
  });
});
