import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { byteRange } from "./serve.ts";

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
      upload: `import.${Buffer.from(name).toString("base64url")}`,
    },
  });
  const book = (await added.json()) as { id: string; files: { id: string }[] };
  const fileId = book.files[0]?.id as string;
  const get = (path: string, headers: Record<string, string> = {}) =>
    app.request(`/api/v1/audiobooks/${fileId}${path}`, { token, headers });
  const onDisk = (track: string) =>
    readFileSync(join(app.audiobookDir, "Author, Ada", name, track));
  return { get, fileId, bookId: book.id, onDisk };
}

describe("audiobook detail", () => {
  it("lists tracks and chapters", async () => {
    const { get, fileId, bookId } = await stored();
    const res = await get("");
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
          url: `/api/v1/audiobooks/${fileId}/tracks/0`,
        },
        {
          position: 1,
          title: "Two",
          url: `/api/v1/audiobooks/${fileId}/tracks/1`,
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

  it("is 404 for an unknown file", async () => {
    const { get } = await stored();
    const app = createTestApp();
    const token = await app.setupAdmin();
    const res = await app.request("/api/v1/audiobooks/nope", { token });
    expect(res.status).toBe(404);
    expect((await get("")).status).toBe(200);
  });
});

describe("audiobook tracks", () => {
  it("streams a whole track", async () => {
    const { get, onDisk } = await stored();
    const res = await get("/tracks/0");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(res.status).toBe(200);
    expect(bytes.equals(onDisk("01 one.mp3"))).toBe(true);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("content-length")).toBe(String(bytes.length));
    expect(res.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(res.headers.get("etag")).toBeTruthy();
    expect(res.headers.get("content-disposition")).toBeNull();
  });

  it("answers a range", async () => {
    const { get, onDisk } = await stored();
    const whole = onDisk("01 one.mp3");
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
    const whole = onDisk("01 one.mp3");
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
    const size = onDisk("01 one.mp3").length;
    const res = await get("/tracks/0", { range: `bytes=${size}-` });
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe(`bytes */${size}`);
  });

  it("is 404 for an unknown position", async () => {
    const { get } = await stored();
    expect((await get("/tracks/9")).status).toBe(404);
  });
});
