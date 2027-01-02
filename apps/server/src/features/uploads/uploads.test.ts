import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Clock } from "../../clock.ts";
import { createTestApp } from "../../test/app.ts";
import {
  copyWithAlbum,
  copyWithChapter,
  copyWithComposer,
  copyWithToneTags,
} from "../../test/audio.ts";
import { testClock } from "../../test/clock.ts";
import { buildEpub, buildPdf, image } from "../../test/epub.ts";
import {
  appendPiece,
  cachedOpened,
  createUpload,
  deleteStaleUploads,
  discardUpload,
  maxPieceBytes,
  maxTrackBytes,
  openUpload,
  removeLegacyUploadsOnce,
  uploadMaxAge,
  uploadState,
} from "./service.ts";

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "../audiobooks/fixtures", name));

type State = {
  id: string;
  files: { name: string; size: number; complete: boolean }[];
  contents: Record<string, unknown> | null;
  error?: { code: string; bookId?: string };
};
type Piece = { size: number; complete: boolean; error?: { code: string } };

async function setup(env: Record<string, string> = {}, clock?: Clock) {
  const t = createTestApp(env, { clock });
  const token = await t.setupAdmin();
  const headers = { authorization: `Bearer ${token}` };
  const create = async () => {
    const res = await t.request("/api/v1/uploads", {
      method: "POST",
      token,
      body: {},
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  const state = async (id: string) => {
    const res = await t.app.request(`/api/v1/uploads/${id}`, { headers });
    return { status: res.status, body: (await res.json()) as State };
  };
  const put = async (
    id: string,
    name: string,
    offset: number,
    total: number,
    bytes: Uint8Array<ArrayBuffer>,
  ) => {
    const query = new URLSearchParams({
      name,
      offset: String(offset),
      total: String(total),
    });
    const res = await t.app.request(`/api/v1/uploads/${id}/files?${query}`, {
      method: "PUT",
      headers,
      body: new Blob([bytes]),
    });
    return { status: res.status, body: (await res.json()) as Piece };
  };
  const folder = (id: string) => join(t.audiobookDir, "_uploads", id);
  return { ...t, token, create, state, put, folder };
}

const pieceSize = 3000;

describe("receiving pieces", () => {
  it("takes one piece of a file at a time", async () => {
    const { create, put, folder } = await setup();
    const bytes = fixture("01 one.mp3");
    const piece = bytes.subarray(0, pieceSize);
    const id = await create();
    const answers = await Promise.all([
      put(id, "one.mp3", 0, bytes.length, piece),
      put(id, "one.mp3", 0, bytes.length, piece),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect(statSync(join(folder(id), "one.mp3.part")).size).toBe(pieceSize);
  });

  it("assembles a file from pieces and drops .part at the end", async () => {
    const { create, state, put, folder } = await setup();
    const bytes = fixture("01 one.mp3");
    const id = await create();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await state(id)).body).toEqual({ id, files: [], contents: null });
    for (let at = 0; at < bytes.length; at += pieceSize) {
      const piece = bytes.subarray(at, at + pieceSize);
      const last = at + pieceSize >= bytes.length;
      const res = await put(id, "01 one.mp3", at, bytes.length, piece);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ size: at + piece.length, complete: last });
      expect((await state(id)).body.files).toEqual([
        { name: "01 one.mp3", size: at + piece.length, complete: last },
      ]);
      expect(existsSync(join(folder(id), "01 one.mp3.part"))).toBe(!last);
    }
    expect(readFileSync(join(folder(id), "01 one.mp3"))).toEqual(bytes);
  });

  it("answers 404 for an unknown upload", async () => {
    const { state, put } = await setup();
    const id = "00000000-0000-4000-8000-000000000000";
    expect((await state(id)).status).toBe(404);
    expect((await put(id, "a.mp3", 0, 3, Buffer.from("abc"))).status).toBe(404);
    expect((await state("nothing")).status).toBe(404);
  });

  it("refuses a piece at an offset other than the held size", async () => {
    const { create, put, folder } = await setup();
    const bytes = fixture("01 one.mp3");
    const id = await create();
    const first = bytes.subarray(0, pieceSize);
    await put(id, "01 one.mp3", 0, bytes.length, first);
    const again = await put(id, "01 one.mp3", 0, bytes.length, first);
    expect(again.status).toBe(409);
    expect(again.body.error?.code).toBe("offset_mismatch");
    expect(again.body).toMatchObject({ error: { size: pieceSize } });
    const ahead = await put(id, "01 one.mp3", 5000, bytes.length, first);
    expect(ahead.status).toBe(409);
    expect(ahead.body).toMatchObject({ error: { size: pieceSize } });
    const rest = await put(
      id,
      "01 one.mp3",
      pieceSize,
      bytes.length,
      bytes.subarray(pieceSize),
    );
    expect(rest.body.complete).toBe(true);
    expect(readFileSync(join(folder(id), "01 one.mp3"))).toEqual(bytes);
  });

  it("resumes from a part left by a dropped connection", async () => {
    const { create, state, put, folder } = await setup();
    const bytes = fixture("01 one.mp3");
    const id = await create();
    writeFileSync(join(folder(id), "01 one.mp3.part"), bytes.subarray(0, 1234));
    expect((await state(id)).body.files).toEqual([
      { name: "01 one.mp3", size: 1234, complete: false },
    ]);
    const res = await put(
      id,
      "01 one.mp3",
      1234,
      bytes.length,
      bytes.subarray(1234),
    );
    expect(res.body).toEqual({ size: bytes.length, complete: true });
    expect(readFileSync(join(folder(id), "01 one.mp3"))).toEqual(bytes);
  });

  it("refuses sizes that are too large with 413", async () => {
    const { create, put } = await setup();
    const id = await create();
    const tooBig = await put(
      id,
      "a.mp3",
      0,
      maxTrackBytes + 1,
      Buffer.from("x"),
    );
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error?.code).toBe("file_too_large");
    const past = await put(id, "a.mp3", 0, 3, Buffer.from("abcd"));
    expect(past.status).toBe(413);
    expect(past.body.error?.code).toBe("file_too_large");
    const long = await put(
      id,
      "a.mp3",
      0,
      maxPieceBytes + 10,
      new Uint8Array(maxPieceBytes + 1),
    );
    expect(long.status).toBe(413);
    expect((await put(id, "a.mp3", 0, 3, Buffer.from("abc"))).status).toBe(200);
  });

  it("refuses a file that is no e-book or audio", async () => {
    const { create, put } = await setup();
    const id = await create();
    const res = await put(id, "notes.txt", 0, 3, Buffer.from("abc"));
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe("unsupported_file");
  });

  it("takes a VTT file of up to 10 MB", async () => {
    const { create, put } = await setup();
    const id = await create();
    const small = await put(id, "a.VTT", 0, 3, Buffer.from("abc"));
    expect(small.status).toBe(200);
    const big = 10 * 1024 * 1024 + 1;
    const refused = await put(id, "b.vtt", 0, big, Buffer.from("abc"));
    expect(refused.status).toBe(413);
    expect(refused.body.error?.code).toBe("file_too_large");
  });

  it("holds no audiobook of VTT files alone", async () => {
    const { create, put, state } = await setup();
    const id = await create();
    await put(id, "a.vtt", 0, 3, Buffer.from("abc"));
    const { status, body } = await state(id);
    expect(status).toBe(404);
    expect(body.error?.code).toBe("not_found");
  });

  it("tells a damaged file from a wrong type when it is read", async () => {
    const { create, put, state } = await setup();
    const damaged = async (name: string, bytes: Uint8Array<ArrayBuffer>) => {
      const id = await create();
      expect((await put(id, name, 0, bytes.length, bytes)).status).toBe(200);
      return (await state(id)).body.error?.code;
    };
    const m4b = fixture("book.m4b");
    expect(await damaged("book.m4b", m4b.subarray(0, 200))).toBe(
      "unreadable_file",
    );
    expect(
      await damaged("book.epub", new TextEncoder().encode("not an e-book")),
    ).toBe("unreadable_file");
    const id = await create();
    const res = await put(id, "notes.txt", 0, 3, Buffer.from("abc"));
    expect(res.body.error?.code).toBe("unsupported_file");
  });

  it("refuses a file of no bytes", async () => {
    const { create, put } = await setup();
    const id = await create();
    const res = await put(id, "a.mp3", 0, 0, new Uint8Array());
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe("validation_failed");
  });

  it("keeps odd names inside the upload", async () => {
    const { create, state, put, folder, audiobookDir } = await setup();
    const id = await create();
    const audio = fixture("01 one.mp3");
    await put(id, "../../x.mp3", 0, audio.length, audio);
    await put(id, "/etc/y.mp3", 0, audio.length, audio);
    await put(id, "Album/01 z.mp3", 0, audio.length, audio);
    expect((await state(id)).body.files.map((f) => f.name)).toEqual([
      "Album/01 z.mp3",
      "_/_/x.mp3",
      "etc/y.mp3",
    ]);
    expect(readFileSync(join(folder(id), "_/_/x.mp3"))).toEqual(audio);
    expect(existsSync(join(audiobookDir, "x.mp3"))).toBe(false);
    expect(existsSync(join(audiobookDir, "_uploads", "x.mp3"))).toBe(false);
  });

  it("takes an e-book whose name is long", async () => {
    const { create, state, put } = await setup();
    const id = await create();
    const epub = buildEpub({ title: "Long" });
    const name = `${"A long title ".repeat(12)}end.epub`;
    expect((await put(id, name, 0, epub.length, epub)).status).toBe(200);
    expect((await state(id)).body.contents).toMatchObject({
      kind: "ebook",
      name,
    });
  });

  it("keeps tracks apart whose long names differ only near their end", async () => {
    const { create, state, put, folder } = await setup();
    const id = await create();
    const long = `Album/${"A long title ".repeat(12)}`;
    const tracks = [
      { name: `${long}9.mp3`, bytes: fixture("01 one.mp3") },
      { name: `${long}10.mp3`, bytes: fixture("02 two.mp3") },
    ];
    for (const { name, bytes } of tracks) {
      const sent = await put(id, name, 0, bytes.length, bytes);
      expect(sent.body).toEqual({ size: bytes.length, complete: true });
    }
    for (const { name, bytes } of tracks) {
      expect(readFileSync(join(folder(id), name))).toEqual(bytes);
    }
    expect((await state(id)).body.contents).toMatchObject({ tracks: 2 });
  });

  it("keeps files and folders apart whose names no disk could hold", async () => {
    const { create, paths, put, folder } = await setup();
    const id = await create();
    const long = "本".repeat(240);
    const tracks = [
      { name: `${long} 1.mp3`, bytes: fixture("01 one.mp3") },
      { name: `${long} 2.mp3`, bytes: fixture("02 two.mp3") },
      { name: `${long} CD 1/1.mp3`, bytes: Buffer.from("three") },
      { name: `${long} CD 2/1.mp3`, bytes: Buffer.from("four") },
    ];
    for (const { name, bytes } of tracks) {
      const [start, rest] = [bytes.subarray(0, 2), bytes.subarray(2)];
      await put(id, name, 0, bytes.length, start);
      const sent = await put(id, name, 2, bytes.length, rest);
      expect(sent.body).toEqual({ size: bytes.length, complete: true });
    }
    const { files } = await uploadState(paths, id);
    expect(files.every(({ name }) => name.endsWith(".mp3"))).toBe(true);
    const held = files.map(({ name }) => readFileSync(join(folder(id), name)));
    expect(held).toHaveLength(tracks.length);
    expect(held).toEqual(
      expect.arrayContaining(tracks.map(({ bytes }) => bytes)),
    );
  });

  it.each([
    ["characters no disk takes", ["Who?.mp3", "Who:.mp3"]],
    ["a name that is changed to the other", ["Who?.mp3", "Who_.mp3"]],
    ["repeated spaces", ["Part  1.mp3", "Part 1.mp3"]],
    ["leading dots", ["..a.mp3", "a.mp3"]],
    ["case", ["who.mp3", "Who.mp3"]],
    ["their folders", ["CD: 1/1.mp3", "CD? 1/1.mp3"]],
    [
      "characters replaced in the longest names",
      [`${"x".repeat(239)}?.mp3`, `${"x".repeat(239)}:.mp3`],
    ],
  ])("keeps tracks apart that differ only in %s", async (_, names) => {
    const { create, state, put, folder } = await setup();
    const id = await create();
    const tracks = [fixture("01 one.mp3"), fixture("02 two.mp3")].map(
      (bytes, index) => ({ name: names[index] as string, bytes }),
    );
    for (const { name, bytes } of tracks) {
      const sent = await put(id, name, 0, bytes.length, bytes.subarray(0, 9));
      expect(sent.body).toEqual({ size: 9, complete: false });
    }
    for (const { name, bytes } of tracks) {
      const sent = await put(id, name, 9, bytes.length, bytes.subarray(9));
      expect(sent.body).toEqual({ size: bytes.length, complete: true });
    }
    const { files, contents } = (await state(id)).body;
    const held = files.map(({ name }) => readFileSync(join(folder(id), name)));
    expect(held).toHaveLength(tracks.length);
    expect(held).toEqual(
      expect.arrayContaining(tracks.map(({ bytes }) => bytes)),
    );
    expect(contents).toMatchObject({ tracks: 2 });
  });

  it("numbers a name that is taken and says what was sent as it", async () => {
    const { create, state, put } = await setup();
    const id = await create();
    for (const name of ["Who?.mp3", "Who:.mp3", "Who_ (2).mp3", "a.mp3"]) {
      await put(id, name, 0, 5, Buffer.from("12"));
    }
    const held = { size: 2, complete: false };
    expect((await state(id)).body.files).toEqual([
      { name: "Who_ (2) (2).mp3", sentAs: "Who_ (2).mp3", ...held },
      { name: "Who_ (2).mp3", sentAs: "Who:.mp3", ...held },
      { name: "Who_.mp3", sentAs: "Who?.mp3", ...held },
      { name: "a.mp3", ...held },
    ]);
  });

  it("keeps an upload's names as long as the upload", async () => {
    const at = Date.parse("2026-12-26T12:00:00Z");
    const clock = testClock(at);
    const { create, put, folder, paths } = await setup({}, clock);
    const id = await create();
    await put(id, "Who?.mp3", 0, 5, Buffer.from("12"));
    const names = `${folder(id)}.names`;
    const [old, recent] = [new Date(at - uploadMaxAge - 1), new Date(at)];
    utimesSync(names, old, old);
    utimesSync(join(folder(id), "Who_.mp3.part"), recent, recent);
    await deleteStaleUploads(paths, clock);
    expect(existsSync(names)).toBe(true);
    await discardUpload(paths, id);
    expect(readdirSync(paths.uploadsDir)).toEqual([]);

    const stale = await create();
    await put(stale, "Who?.mp3", 0, 2, Buffer.from("12"));
    utimesSync(join(folder(stale), "Who_.mp3"), old, old);
    utimesSync(folder(stale), old, old);
    await deleteStaleUploads(paths, clock);
    expect(readdirSync(paths.uploadsDir)).toEqual([]);
  });

  it("takes at most 500 files", async () => {
    const { create, put, folder } = await setup();
    const id = await create();
    for (let n = 0; n < 500; n++) {
      writeFileSync(join(folder(id), n === 1 ? "1.mp3.part" : `${n}.mp3`), "x");
    }
    const refused = await put(id, "extra.mp3", 0, 3, Buffer.from("abc"));
    expect(refused.status).toBe(409);
    expect(refused.body.error?.code).toBe("too_many_files");
    expect((await put(id, "1.mp3", 1, 2, Buffer.from("y"))).status).toBe(200);
  });

  it("counts VTT files apart from the 500 audio files", async () => {
    const { create, put, folder } = await setup();
    const id = await create();
    for (let n = 0; n < 500; n++) {
      writeFileSync(join(folder(id), `${n}.mp3`), "x");
    }
    const vtt = await put(id, "0.vtt", 0, 3, Buffer.from("abc"));
    expect(vtt.status).toBe(200);
    for (let n = 1; n < 500; n++) {
      writeFileSync(join(folder(id), `${n}.vtt`), "x");
    }
    const refused = await put(id, "extra.vtt", 0, 3, Buffer.from("abc"));
    expect(refused.body.error?.code).toBe("too_many_files");
  });

  it("rejects pieces for an already-complete file without creating a .part", async () => {
    const { create, put, folder } = await setup();
    const id = await create();
    const audio = fixture("01 one.mp3");
    expect((await put(id, "a.mp3", 0, audio.length, audio)).status).toBe(200);

    const again = await put(
      id,
      "a.mp3",
      audio.length,
      audio.length + 1,
      Buffer.from("x"),
    );
    expect(again.status).toBe(409);
    expect(again.body.error?.code).toBe("offset_mismatch");
    expect((again.body.error as { size?: number }).size).toBe(audio.length);
    expect(existsSync(join(folder(id), "a.mp3.part"))).toBe(false);
  });

  it("rejects changing total across pieces of the same file", async () => {
    const { create, put } = await setup();
    const id = await create();
    expect((await put(id, "a.mp3", 0, 10, Buffer.from("12345"))).status).toBe(
      200,
    );
    const changed = await put(id, "a.mp3", 5, 12, Buffer.from("67890"));
    expect(changed.status).toBe(400);
    expect(changed.body.error?.code).toBe("bad_request");
  });

  it("removes the empty .part file when a piece fails at offset 0", async () => {
    const { create, put, folder } = await setup();
    const id = await create();
    const bad = await put(id, "a.mp3", 0, 3, Buffer.from("12345"));
    expect(bad.status).toBe(413);
    expect(existsSync(join(folder(id), "a.mp3.part"))).toBe(false);
    expect(existsSync(join(folder(id), "a.mp3.part.total"))).toBe(false);
  });

  it("returns 400 bad_request on file and directory path collisions", async () => {
    const { create, put } = await setup();
    const id = await create();
    const audio = fixture("01 one.mp3");
    expect((await put(id, "a/b.mp3", 0, audio.length, audio)).status).toBe(200);
    const underFile = await put(id, "a/b.mp3/c.mp3", 0, audio.length, audio);
    expect(underFile.status).toBe(400);
    expect(underFile.body.error?.code).toBe("bad_request");

    const id2 = await create();
    expect(
      (await put(id2, "a/b.mp3/c.mp3", 0, audio.length, audio)).status,
    ).toBe(200);
    const overDir = await put(id2, "a/b.mp3", 0, audio.length, audio);
    expect(overDir.status).toBe(400);
    expect(overDir.body.error?.code).toBe("bad_request");
  });

  it("deletes uploads whose newest file is old when a new one is created", async () => {
    const { create, put, folder, audiobookDir } = await setup();
    const old = await create();
    await put(old, "a.mp3", 0, 3, Buffer.from("abc"));
    const fresh = await create();
    await put(fresh, "a.mp3", 0, 3, Buffer.from("abc"));
    const longAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
    utimesSync(join(folder(old), "a.mp3"), longAgo, longAgo);
    utimesSync(folder(old), longAgo, longAgo);
    const empty = await create();
    utimesSync(folder(empty), longAgo, longAgo);
    await create();
    expect(readdirSync(join(audiobookDir, "_uploads")).sort()).not.toContain(
      old,
    );
    expect(existsSync(folder(empty))).toBe(false);
    expect(existsSync(folder(fresh))).toBe(true);
  });

  it("counts an upload's age by the server's clock", async () => {
    const clock = testClock(Date.now());
    const { create, put, folder } = await setup({}, clock);
    const kept = await create();
    await put(kept, "a.mp3", 0, 3, Buffer.from("abc"));
    clock.advance(23 * 60 * 60 * 1000);
    await create();
    expect(existsSync(folder(kept))).toBe(true);
    clock.advance(2 * 60 * 60 * 1000);
    await create();
    expect(existsSync(folder(kept))).toBe(false);
  });

  it("caps a file at the demo limit", async () => {
    const { create, put } = await setup({ DEMO: "on" });
    const id = await create();
    const res = await put(id, "a.mp3", 0, 21 * 1024 * 1024, Buffer.from("x"));
    expect(res.status).toBe(413);
    expect((await put(id, "a.mp3", 0, 1, Buffer.from("x"))).status).toBe(200);
  });

  it("refuses a piece when the demo has no room", async () => {
    const { create, put, audiobookDir } = await setup({ DEMO: "on" });
    const id = await create();
    mkdirSync(join(audiobookDir, "big"), { recursive: true });
    const big = join(audiobookDir, "big", "file");
    writeFileSync(big, "");
    truncateSync(big, 1024 ** 3 + 1);
    const res = await put(id, "a.mp3", 0, 1, Buffer.from("x"));
    expect(res.status).toBe(507);
  });
});

describe("an audiobook's narrators", () => {
  async function staged() {
    const app = await setup();
    const file = join(app.audiobookDir, "composed.mp3");
    copyWithComposer("01 one.mp3", file, "Nora Narrator");
    const bytes = new Uint8Array(readFileSync(file));
    const id = await app.create();
    await app.put(id, "01 one.mp3", 0, bytes.length, bytes);
    const json = async (path: string, method: string, body?: unknown) => {
      const res = await app.request(`/api/v1/books${path}`, {
        method,
        token: app.token,
        body,
      });
      return (await res.json()) as { id: string; narrators: string[] };
    };
    return { ...app, id, json };
  }

  it("add one book when the request is sent again", async () => {
    const { json, id } = await staged();
    const send = () =>
      json("", "POST", {
        id: "6f1c1f0a-5a4a-4d55-9c0e-3a2b1f6d7e81",
        title: "New",
        upload: id,
      });
    const book = await send();
    expect(await send()).toEqual(book);
  });

  it("are offered for the form", async () => {
    const { state, id } = await staged();
    expect((await state(id)).body.contents).toMatchObject({
      candidate: { narrators: ["Nora Narrator"] },
    });
  });

  it("fill a new book that is sent without the field", async () => {
    const { json, id } = await staged();
    const book = await json("", "POST", { title: "New", upload: id });
    expect(book.narrators).toEqual(["Nora Narrator"]);
  });

  it("stay away from a new book whose field was cleared", async () => {
    const { json, id } = await staged();
    const book = await json("", "POST", {
      title: "New",
      narrators: [],
      upload: id,
    });
    expect(book.narrators).toEqual([]);
  });

  it.each([
    { typed: [], expected: ["Nora Narrator"] },
    { typed: ["Hal Hand"], expected: ["Hal Hand"] },
  ])(
    "fill a book of the library only when it has none: $typed",
    async ({ typed, expected }) => {
      const { json, id } = await staged();
      const owned = await json("", "POST", {
        title: "Owned",
        narrators: typed,
        copy: {},
      });
      await json(`/${owned.id}/files`, "POST", { upload: id });
      expect((await json(`/${owned.id}`, "GET")).narrators).toEqual(expected);
    },
  );
});

describe("the long texts of an audiobook's tags", () => {
  async function send(name: string, copy: (to: string) => void) {
    const app = await setup();
    const file = join(app.audiobookDir, name);
    copy(file);
    const bytes = new Uint8Array(readFileSync(file));
    const id = await app.create();
    await app.put(id, name, 0, bytes.length, bytes);
    return { ...app, id };
  }

  it("are offered for the form as a book takes them", async () => {
    const authors = Array.from({ length: 30 }, (_, i) => `Author Number ${i}`);
    const { state, id } = await send("book.m4b", (to) =>
      copyWithToneTags(
        "book.m4b",
        to,
        {},
        { "©alb": "a".repeat(5000), "©ART": authors.join(", ") },
      ),
    );
    expect((await state(id)).body.contents).toMatchObject({
      candidate: { title: "a".repeat(500), authors: authors.slice(0, 20) },
    });
  });

  it.each([
    {
      name: "one.mp3",
      copy: (to: string) => copyWithChapter("01 one.mp3", to, "t".repeat(5000)),
      titles: { tracks: ["one"], chapters: ["t".repeat(500)] },
    },
    {
      name: "book.m4b",
      copy: (to: string) =>
        copyWithToneTags("book.m4b", to, {}, { "©nam": "t".repeat(5000) }),
      titles: {
        tracks: ["t".repeat(500)],
        chapters: ["Opening", "Middle Part", "Ende"],
      },
    },
  ])("are cut in the titles inside $name", async ({ name, copy, titles }) => {
    const { request, token, id } = await send(name, copy);
    const added = await request("/api/v1/books", {
      method: "POST",
      token,
      body: { title: "New", upload: id },
    });
    const { files } = (await added.json()) as { files: { id: string }[] };
    const res = await request(`/api/v1/files/${files[0]?.id}/tracks`, {
      token,
    });
    const { tracks, chapters } = (await res.json()) as Record<
      "tracks" | "chapters",
      { title: string }[]
    >;
    expect({
      tracks: tracks.map(({ title }) => title),
      chapters: chapters.map(({ title }) => title),
    }).toEqual(titles);
  });
});

describe("what an upload holds", () => {
  it("holds nothing to show until every file is complete", async () => {
    const { create, state, put } = await setup();
    const bytes = fixture("01 one.mp3");
    const id = await create();
    await put(id, "01 one.mp3", 0, bytes.length, bytes.subarray(0, pieceSize));
    expect((await state(id)).body.contents).toBeNull();
  });

  it("shows sent audio files as an audiobook", async () => {
    const { create, state, put } = await setup();
    const id = await create();
    for (const name of ["01 one.mp3", "02 two.mp3"]) {
      const bytes = fixture(name);
      await put(id, name, 0, bytes.length, bytes);
    }
    expect((await state(id)).body.contents).toMatchObject({
      kind: "audiobook",
      name: "Audiobook",
      tracks: 2,
      candidate: { title: "Two Files", authors: ["Ada Author"] },
    });
  });

  it("describes Libation's audiobook as the import folder does", async () => {
    const { create, state, put, request, token, audiobookDir } = await setup();
    const file = join(audiobookDir, "gretchen.m4b");
    copyWithToneTags(
      "book.m4b",
      file,
      {
        SUBTITLE: "Eine unmögliche Liebe",
        SERIES: "Die Gretchen-Reihe",
        PART: "1",
        LANGUAGE: "German",
        AUDIBLE_ASIN: "3844926364",
      },
      {
        "©nam": "Stay Away from Gretchen",
        "©alb": "Stay Away from Gretchen: Eine unmögliche Liebe (Ungekürzt)",
        "©ART": "Susanne Abel, Bob Writer - Vorwort",
        "©des": "Greta wird 84.",
        "©gen": "Historische Romane",
      },
    );
    const bytes = new Uint8Array(readFileSync(file));
    const id = await create();
    await put(id, "Gretchen.m4b", 0, bytes.length, bytes);
    const candidate = async () => {
      const { contents } = (await state(id)).body;
      const { matches, ...about } = (
        contents as { candidate: { matches: { reason: string }[] } }
      ).candidate;
      return { ...about, known: matches.map(({ reason }) => reason) };
    };
    const about = {
      title: "Stay Away from Gretchen",
      subtitle: "Eine unmögliche Liebe",
      authors: ["Susanne Abel"],
      narrators: [],
      publishedYear: null,
      description: "Greta wird 84.",
      genreId: expect.any(String),
      language: "de",
      isbn13: "9783844926361",
      series: { id: null, name: "Die Gretchen-Reihe", position: 1 },
      known: [],
    };
    expect(await candidate()).toEqual(about);

    const add = async (body: object) => {
      const res = await request("/api/v1/books", {
        method: "POST",
        token,
        body: { copy: {}, ...body },
      });
      return (await res.json()) as { id: string; series: { id: string } };
    };
    // An ISBN of a book that shares neither title nor author is most likely
    // wrong in one of the two.
    const other = await add({
      title: "Emma",
      authors: ["Jane Austen"],
      isbns: ["9783844926361"],
      seriesName: "die gretchen-reihe",
    });
    expect(await candidate()).toEqual({
      ...about,
      isbn13: null,
      series: { id: other.series.id, name: "die gretchen-reihe", position: 1 },
    });
    await request(`/api/v1/books/${other.id}`, {
      method: "PATCH",
      token,
      body: { title: "Gretchen", authors: ["Susanne Abel"] },
    });
    expect(await candidate()).toMatchObject({
      isbn13: "9783844926361",
      known: ["isbn"],
    });
  });

  it("names a set of discs without the disc", async () => {
    const { create, state, put, audiobookDir } = await setup();
    const id = await create();
    for (const [i, name] of ["01 one.mp3", "02 two.mp3"].entries()) {
      const file = join(audiobookDir, name);
      copyWithAlbum(name, file, `Emma Part ${i + 1}`);
      const bytes = new Uint8Array(readFileSync(file));
      await put(id, `Part ${i + 1}/${name}`, 0, bytes.length, bytes);
    }
    expect((await state(id)).body.contents).toMatchObject({
      tracks: 2,
      candidate: { title: "Emma" },
    });
  });

  it("shows an EPUB as an e-book with its cover", async () => {
    const { create, state, put, request, token } = await setup();
    const epub = buildEpub({
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
      cover: { data: await image("png"), type: "image/png" },
    });
    const id = await create();
    await put(id, "Rose.epub", 0, epub.length, epub);
    const { contents } = (await state(id)).body;
    expect(contents).toMatchObject({
      kind: "ebook",
      name: "Rose.epub",
      format: "epub",
      size: epub.length,
      isProtected: false,
      candidate: { title: "The Name of the Rose", authors: ["Umberto Eco"] },
      coverUrl: `/api/v1/uploads/${id}/cover`,
    });
    const cover = await request(contents?.coverUrl as string, { token });
    expect(cover.headers.get("content-type")).toBe("image/png");
  });

  it("holds an e-book on its own", async () => {
    const { create, put } = await setup();
    const pdf = buildPdf();
    const audio = fixture("01 one.mp3");
    const ebookFirst = await create();
    await put(ebookFirst, "a.pdf", 0, pdf.length, pdf);
    const refused = await put(ebookFirst, "b.pdf", 0, pdf.length, pdf);
    expect(refused.status).toBe(409);
    expect(refused.body.error?.code).toBe("too_many_files");
    expect(
      (await put(ebookFirst, "a.mp3", 0, audio.length, audio)).status,
    ).toBe(409);

    const audioFirst = await create();
    await put(audioFirst, "a.mp3", 0, audio.length, audio);
    expect((await put(audioFirst, "a.pdf", 0, pdf.length, pdf)).status).toBe(
      409,
    );
  });

  it("caps an e-book at 300 MB", async () => {
    const { create, put } = await setup();
    const id = await create();
    const res = await put(id, "a.pdf", 0, 300 * 1024 * 1024 + 1, buildPdf());
    expect(res.status).toBe(413);
  });

  it("refuses files the library has", async () => {
    const { create, state, put, upload, token, request } = await setup();
    const pdf = buildPdf();
    const first = await upload(token, [{ name: "a.pdf", bytes: pdf }]);
    const added = await request("/api/v1/books", {
      method: "POST",
      token,
      body: { title: "Scan", upload: first },
    });
    const { id: bookId } = (await added.json()) as { id: string };
    const again = await create();
    await put(again, "a.pdf", 0, pdf.length, pdf);
    const res = await state(again);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: "duplicate_file", bookId });
  });

  it("reports matches for e-book and audiobook uploads", async () => {
    const { create, state, put, token, request } = await setup();
    const ebookBook = (await (
      await request("/api/v1/books", {
        method: "POST",
        token,
        body: {
          title: "The Name of the Rose",
          authors: ["Umberto Eco"],
          isbns: ["9780156001311"],
          copy: {},
        },
      })
    ).json()) as { id: string };
    const audioBook = (await (
      await request("/api/v1/books", {
        method: "POST",
        token,
        body: {
          title: "Two Files",
          authors: ["Ada Author"],
          wantToRead: true,
        },
      })
    ).json()) as { id: string };

    const epub = buildEpub({
      title: "The Name of the Rose",
      authors: ["Umberto Eco"],
    });
    const epubUpload = await create();
    await put(epubUpload, "Rose.epub", 0, epub.length, epub);
    expect((await state(epubUpload)).body.contents).toMatchObject({
      kind: "ebook",
      candidate: {
        matches: [
          {
            book: { id: ebookBook.id, title: "The Name of the Rose" },
            reason: "title_author",
            copies: [{}],
            files: [],
            borrowed: null,
            reading: null,
          },
        ],
      },
    });

    const audioUpload = await create();
    for (const name of ["01 one.mp3", "02 two.mp3"]) {
      const bytes = fixture(name);
      await put(audioUpload, name, 0, bytes.length, bytes);
    }
    expect((await state(audioUpload)).body.contents).toMatchObject({
      kind: "audiobook",
      candidate: {
        matches: [
          {
            book: { id: audioBook.id, title: "Two Files" },
            reason: "title_author",
            copies: [],
            files: [],
            borrowed: null,
            reading: { status: "want" },
          },
        ],
      },
    });
  });
});

describe("legacy uploads cleanup", () => {
  it("removes DATA_DIR/uploads once", async () => {
    const t = createTestApp();
    const legacy = join(t.paths.dataDir, "uploads");
    mkdirSync(legacy, { recursive: true });
    writeFileSync(join(legacy, "leftover.epub"), "old");

    await removeLegacyUploadsOnce(t.db, t.paths);
    expect(existsSync(legacy)).toBe(false);

    // Recorded in meta, so a later run does not touch it again.
    mkdirSync(legacy, { recursive: true });
    await removeLegacyUploadsOnce(t.db, t.paths);
    expect(existsSync(legacy)).toBe(true);
  });

  it("removes stale uploads on startup while keeping fresh ones", async () => {
    const clock = testClock(Date.now());
    const t = createTestApp({}, { clock });
    const staleId = await createUpload(t.paths, clock);
    const staleDir = join(t.paths.uploadsDir, staleId);
    writeFileSync(join(staleDir, "track.mp3"), "old");
    const oldTime = new Date(clock.now() - uploadMaxAge - 60_000);
    utimesSync(join(staleDir, "track.mp3"), oldTime, oldTime);
    utimesSync(staleDir, oldTime, oldTime);

    const freshId = await createUpload(t.paths, clock);
    const freshDir = join(t.paths.uploadsDir, freshId);
    writeFileSync(join(freshDir, "track.mp3"), "new");

    await deleteStaleUploads(t.paths, clock);

    expect(existsSync(staleDir)).toBe(false);
    expect(existsSync(freshDir)).toBe(true);
  });
});

describe("openUpload cache", () => {
  it("reuses cached inspection results until appendPiece or discardUpload invalidates them", async () => {
    const t = createTestApp();
    const id = await createUpload(t.paths, t.clock);
    const track1 = fixture("01 one.mp3");
    const track2 = fixture("02 two.mp3");

    await appendPiece(
      t.paths,
      id,
      "01 one.mp3",
      { offset: 0, total: track1.length },
      new Blob([track1]).stream(),
    );

    const first = await openUpload(t.db, t.paths, id);
    const second = await openUpload(t.db, t.paths, id);
    expect(second).toBe(first);
    expect(first.kind).toBe("audiobook");
    if (first.kind === "audiobook") {
      expect(first.staged.layout.tracks).toHaveLength(1);
    }

    // Mutating the upload invalidates the cached inspection.
    await appendPiece(
      t.paths,
      id,
      "02 two.mp3",
      { offset: 0, total: track2.length },
      new Blob([track2]).stream(),
    );
    const afterAppend = await openUpload(t.db, t.paths, id);
    expect(afterAppend).not.toBe(first);
    expect(afterAppend.kind).toBe("audiobook");
    if (afterAppend.kind === "audiobook") {
      expect(afterAppend.staged.layout.tracks).toHaveLength(2);
    }

    // Discarding invalidates the cache so openUpload sees the upload is gone.
    await discardUpload(t.paths, id);
    await expect(openUpload(t.db, t.paths, id)).rejects.toMatchObject({
      status: 404,
      code: "not_found",
    });
  });
});

describe("the inspection cache", () => {
  it("holds no file bytes", async () => {
    const app = createTestApp();
    const token = await app.setupAdmin();
    const epub = buildEpub({ title: "Cached" });
    const id = await app.upload(token, [{ name: "book.epub", bytes: epub }]);
    const opened = await openUpload(app.db, app.paths, id);
    expect(opened.kind).toBe("ebook");
    const seen = new Set<unknown>();
    const holdsBytes = (value: unknown): boolean => {
      if (value instanceof Uint8Array) return value.length >= epub.length;
      if (typeof value !== "object" || value === null || seen.has(value)) {
        return false;
      }
      seen.add(value);
      return Object.values(value).some(holdsBytes);
    };
    expect(cachedOpened().length).toBeGreaterThan(0);
    expect(cachedOpened().some(holdsBytes)).toBe(false);
  });
});
