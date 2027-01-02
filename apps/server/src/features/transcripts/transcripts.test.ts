import { join } from "node:path";
import { readWebVtt, writeWebVtt } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  audioTrack,
  bookFile,
  transcript,
  transcriptLine,
} from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { lineRoom } from "./store.ts";

type State = {
  createdAt: number;
  tracks: { name: string; duration: number }[];
  transcript: {
    createdAt: number;
    lines: number;
    until: number | null;
    inBrowser: boolean;
    model: string | null;
  } | null;
};

const vtt = (...starts: number[]) =>
  writeWebVtt(
    starts.map((start) => ({
      start,
      end: start + 400,
      text: `at ${start}`,
    })),
  );

const perTrack = [
  { name: "01 - One.vtt", text: vtt(500) },
  { name: "02 - Two.vtt", text: vtt(500) },
];

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const imported = async (name: string, fixtures: [string, string][]) => {
    for (const [fixture, to] of fixtures) {
      copyFixture(fixture, join(app.audiobookDir, "_import", to));
    }
    return app.startUpload(token, { import: name });
  };
  const added = await app.request("/api/v1/books", {
    method: "POST",
    token,
    body: {
      title: "Two Files",
      authors: ["Ada Author"],
      upload: await imported("Two Files", [
        ["01 one.mp3", "Two Files/01 one.mp3"],
        ["02 two.mp3", "Two Files/02 two.mp3"],
      ]),
    },
  });
  const book = (await added.json()) as { id: string; files: { id: string }[] };
  const fileId = book.files[0]?.id ?? "";
  const url = (id = fileId) => `/api/v1/files/${id}/transcript`;

  const state = async () =>
    (await (await app.request(url(), { token })).json()) as State;
  const put = async (
    files: { name: string; text: string }[],
    { createdAt, as = token }: { createdAt?: number; as?: string } = {},
  ) =>
    app.request(url(), {
      method: "PUT",
      token: as,
      body: { createdAt: createdAt ?? (await state()).createdAt, files },
    });
  const download = () => app.request(`${url()}.vtt`, { token });
  const lines = async () =>
    (await app.request(`${url()}/lines`, { token })).json();
  const total = async () =>
    (await state()).tracks.reduce((sum, track) => sum + track.duration, 0);
  const append = async (
    from: number,
    to: number,
    starts = [from],
    {
      createdAt,
      model,
      replaces,
    }: { createdAt?: number; model?: string; replaces?: number } = {},
  ) =>
    app.request(`${url()}/lines`, {
      method: "POST",
      token,
      body: {
        createdAt: createdAt ?? (await state()).createdAt,
        model,
        replaces,
        from,
        to,
        lines: starts.map((start) => ({
          start,
          end: start + 400,
          text: `at ${start}`,
        })),
      },
    });
  const downloadedStarts = async () =>
    readWebVtt(await (await download()).text())?.map((line) => line.start);
  const replaceAudio = async () =>
    app.request(`/api/v1/books/${book.id}/files`, {
      method: "POST",
      token,
      body: {
        upload: await imported("Spike Book.m4b", [
          ["book.m4b", "Spike Book.m4b"],
        ]),
        replace: true,
      },
    });
  const addOther = async () => {
    const res = await app.request("/api/v1/books", {
      method: "POST",
      token,
      body: {
        title: "Other",
        upload: await imported("Other.m4b", [["book.m4b", "Other.m4b"]]),
      },
    });
    const { files } = (await res.json()) as { files: { id: string }[] };
    return files[0]?.id ?? "";
  };
  return {
    ...app,
    addOther,
    token,
    bookId: book.id,
    fileId,
    url,
    state,
    put,
    download,
    lines,
    downloadedStarts,
    replaceAudio,
    total,
    append,
  };
}

const errorCode = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;

describe("transcripts", () => {
  it("stores one file per track", async () => {
    const { state, put, download } = await setup();
    const before = await state();
    expect(before.tracks.map((track) => track.name)).toEqual([
      "01 - One.mp3",
      "02 - Two.mp3",
    ]);
    expect(before.transcript).toBeNull();
    expect((await download()).status).toBe(404);

    const res = await put(perTrack);
    expect(res.status).toBe(200);
    expect(((await res.json()) as State).transcript?.lines).toBe(2);
    const file = await download();
    expect(file.headers.get("content-type")).toBe("text/vtt; charset=utf-8");
    expect(file.headers.get("cache-control")).toBe("private, no-cache");
    expect(file.headers.get("content-disposition")).toContain(
      'attachment; filename="Two Files.vtt"',
    );
    const second = before.tracks[0]?.duration ?? 0;
    expect(await file.text()).toBe(
      writeWebVtt(
        [500, second + 500].map((start) => ({
          start,
          end: start + 400,
          text: "at 500",
        })),
      ),
    );
  });

  it("stores one file for the whole book", async () => {
    const { put, download, downloadedStarts } = await setup();
    await put([{ name: "book.vtt", text: vtt(500, 3000) }]);
    expect(await downloadedStarts()).toEqual([500, 3000]);
    const first = await (await download()).text();
    await put([{ name: "again.vtt", text: first }]);
    expect(await (await download()).text()).toBe(first);
  });

  it("replaces what is there", async () => {
    const { state, put } = await setup();
    await put(perTrack);
    await put([{ name: "book.vtt", text: vtt(100, 200, 300) }]);
    expect((await state()).transcript?.lines).toBe(3);
  });

  it("keeps each audiobook's transcript to itself", async () => {
    const { request, token, state, put, download, addOther } = await setup();
    await put(perTrack);
    const own = await (await download()).text();
    const other = `/api/v1/files/${await addOther()}/transcript`;
    const { createdAt } = (await (
      await request(other, { token })
    ).json()) as State;
    const res = await request(other, {
      method: "PUT",
      token,
      body: {
        createdAt,
        files: [{ name: "o.vtt", text: vtt(100, 200, 300) }],
      },
    });
    expect(res.status).toBe(200);
    expect((await state()).transcript?.lines).toBe(2);
    expect(await (await download()).text()).toBe(own);
  });

  it.each([
    ["three files", [...perTrack, { name: "3.vtt", text: vtt(0) }]],
    ["no WebVTT", [{ name: "a.vtt", text: "hello" }]],
    ["no lines", [{ name: "a.vtt", text: "WEBVTT\n" }]],
    ["a line long after the end", [{ name: "a.vtt", text: vtt(60_000) }]],
  ])("refuses %s", async (_, files) => {
    const { state, put } = await setup();
    const res = await put(files);
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("invalid_transcript");
    expect((await state()).transcript).toBeNull();
  });

  it("refuses an audiobook with a track of unknown length", async () => {
    const { db, put } = await setup();
    db.update(audioTrack)
      .set({ duration: 0 })
      .where(eq(audioTrack.position, 1))
      .run();
    const res = await put(perTrack);
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("invalid_transcript");
  });

  it("refuses a transcript for audio that was replaced since", async () => {
    const { state, put, replaceAudio } = await setup();
    const { createdAt } = await state();
    expect((await replaceAudio()).status).toBe(201);
    const res = await put(perTrack, { createdAt });
    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe("audiobook_replaced");
    expect((await state()).transcript).toBeNull();
  });

  it("lets a member add and remove it", async () => {
    const { request, signIn, token, url, state, put } = await setup();
    await request("/api/v1/users", {
      method: "POST",
      token,
      body: {
        name: "Member",
        email: "member@example.com",
        password: "password123",
        role: "member",
      },
    });
    const member = (await signIn("member@example.com", "password123")).token;
    const as = member ?? "";

    expect((await put(perTrack, { as })).status).toBe(200);
    const removed = await request(url(), { method: "DELETE", token: as });
    expect(removed.status).toBe(204);
    expect((await state()).transcript).toBeNull();
    const again = await request(url(), { method: "DELETE", token: as });
    expect(again.status).toBe(204);
  });

  it("leaves a transcript that took the place of the one to remove", async () => {
    const { request, token, url, state, put } = await setup();
    await put(perTrack);
    const createdAt = (await state()).transcript?.createdAt ?? 0;
    const remove = (seen: number) =>
      request(`${url()}?createdAt=${seen}`, { method: "DELETE", token });

    expect((await remove(createdAt - 1)).status).toBe(204);
    expect((await state()).transcript).toMatchObject({
      createdAt,
      hasCopies: true,
    });
    expect((await remove(createdAt)).status).toBe(204);
    expect((await state()).transcript).toBeNull();
    expect((await remove(createdAt)).status).toBe(204);
  });

  it("takes 3 MB and refuses 11 MB", async () => {
    const { put } = await setup();
    const ofSize = (megabytes: number) => {
      const cue = `00:00:01.000 --> 00:00:01.500\n${"word ".repeat(20)}\n\n`;
      const cues = Math.ceil((megabytes * 1024 * 1024) / cue.length);
      return [{ name: "a.vtt", text: `WEBVTT\n\n${cue.repeat(cues)}` }];
    };
    expect((await put(ofSize(3))).status).toBe(200);
    const res = await put(ofSize(11));
    expect(res.status).toBe(413);
    expect(await errorCode(res)).toBe("file_too_large");
  });

  it("answers 400 for an e-book and 404 for an unknown file", async () => {
    const { db, request, token, bookId, url } = await setup();
    db.insert(bookFile)
      .values({
        id: "pdf",
        bookId,
        format: "pdf",
        path: "a.pdf",
        size: 1,
        sha256: "a",
        uploadSha256: "a",
      })
      .run();
    const body = { createdAt: 0, files: perTrack };
    for (const [method, path, sent] of [
      ["GET", url("pdf")],
      ["PUT", url("pdf"), body],
      ["GET", `${url("pdf")}.vtt`],
      ["GET", `${url("pdf")}/lines`],
      ["DELETE", url("pdf")],
    ] as const) {
      const res = await request(path, { method, token, body: sent });
      expect(res.status).toBe(400);
      expect(await errorCode(res)).toBe("not_audiobook");
      const unknown = await request(path.replace("pdf", "none"), {
        method,
        token,
        body: sent,
      });
      expect(unknown.status).toBe(404);
    }
  });

  it("gives the lines on the whole book's timeline", async () => {
    const { put, lines, state, request, url, token } = await setup();
    const none = await request(`${url()}/lines`, { token });
    expect(none.status).toBe(404);
    expect(await errorCode(none)).toBe("not_found");

    await put(perTrack);
    const [first] = (await state()).tracks;
    const second = 500 + (first?.duration ?? 0);
    expect(await lines()).toEqual({
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      createdAt: (await state()).transcript?.createdAt,
      until: null,
      inBrowser: false,
      lines: [
        { start: 500, end: 900, text: "at 500" },
        { start: second, end: second + 400, text: "at 500" },
      ],
    });
  });

  it("says how far the lines of an unfinished transcript reach", async () => {
    const { append, lines } = await setup();
    await append(0, 2500, [500]);
    expect(await lines()).toMatchObject({
      until: 2500,
      lines: [{ start: 500, end: 900, text: "at 500" }],
    });
  });

  it("makes a transcript in two pieces", async () => {
    const { state, total, append, downloadedStarts } = await setup();
    const end = await total();

    const first = await append(0, 2500, [500]);
    expect(first.status).toBe(200);
    expect(((await first.json()) as State).transcript).toMatchObject({
      lines: 1,
      until: 2500,
      inBrowser: true,
    });
    expect(await downloadedStarts()).toEqual([500]);

    expect((await append(2500, end, [3000])).status).toBe(200);
    expect((await state()).transcript).toMatchObject({
      lines: 2,
      until: null,
      inBrowser: true,
    });
    expect(await downloadedStarts()).toEqual([500, 3000]);
  });

  it.each<
    [string, (app: Awaited<ReturnType<typeof setup>>) => unknown, number]
  >([
    ["twice the same piece", ({ append }) => append(0, 2500), 0],
    ["a gap", ({ append }) => append(0, 2000), 2500],
    ["a piece after an upload", ({ put }) => put(perTrack), 2500],
    [
      "a piece after the transcript was removed",
      async ({ append, request, url, token }) => {
        await append(0, 2500);
        await request(url(), { method: "DELETE", token });
      },
      2500,
    ],
  ])("refuses a piece: %s", async (_, before, from) => {
    const app = await setup();
    await before(app);
    const unchanged = await app.state();

    const res = await app.append(from, from + 1000);
    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe("transcript_moved_on");
    expect(await app.state()).toEqual(unchanged);
  });

  it("refuses lines for audio that was replaced since", async () => {
    const { state, append, replaceAudio } = await setup();
    const { createdAt } = await state();
    expect((await replaceAudio()).status).toBe(201);
    const res = await append(0, 1000, [0], { createdAt });
    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe("audiobook_replaced");
    expect((await state()).transcript).toBeNull();
  });

  it.each([
    ["ending past the book", 0, 60_000, [0]],
    ["ending where it starts", 0, 0, []],
    ["with a line before it", 1000, 2000, [500]],
    ["with a line past it", 0, 1000, [700]],
  ])("refuses a piece %s", async (_, from, to, starts) => {
    const { state, append } = await setup();
    const res = await append(from, to, starts);
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("invalid_transcript");
    expect((await state()).transcript).toBeNull();
  });

  it("refuses a line that ends before it starts", async () => {
    const { request, token, url, state } = await setup();
    const res = await request(`${url()}/lines`, {
      method: "POST",
      token,
      body: {
        createdAt: (await state()).createdAt,
        from: 0,
        to: 1000,
        lines: [{ start: 500, end: 400, text: "back" }],
      },
    });
    expect(await errorCode(res)).toBe("invalid_transcript");
  });

  it("refuses pieces for a track of unknown length", async () => {
    const { db, append } = await setup();
    db.update(audioTrack)
      .set({ duration: 0 })
      .where(eq(audioTrack.position, 1))
      .run();
    const res = await append(0, 1000);
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("invalid_transcript");
  });

  it("keeps to its own room", async () => {
    const { db, state, append } = await setup();
    await append(0, 1000);
    const id = db.select().from(transcript).get()?.id ?? 0;
    db.insert(transcriptLine)
      .values({ id: (id + 1) * lineRoom - 1, start: 0, end: 1, text: "last" })
      .run();

    const res = await append(1000, 2000);
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("invalid_transcript");
    expect((await state()).transcript).toMatchObject({ until: 1000 });
  });

  it("remembers the model, and takes no piece from another", async () => {
    const { state, append } = await setup();
    await append(0, 1000, [0], { model: "Small" });
    const other = await append(1000, 2000, [1000], { model: "Large" });
    expect(other.status).toBe(409);
    expect(await errorCode(other)).toBe("transcript_moved_on");
    await append(1000, 2000, [1000], { model: "Small" });
    expect((await state()).transcript).toMatchObject({
      lines: 2,
      until: 2000,
      inBrowser: true,
      model: "Small",
    });
  });

  it("takes pieces of a page from before there was a choice", async () => {
    const { state, append } = await setup();
    await append(0, 1000);
    expect((await state()).transcript?.model).toBe("Cohere Transcribe 2.0");
  });

  it.each<
    [string, (app: Awaited<ReturnType<typeof setup>>) => Promise<unknown>]
  >([
    ["an uploaded transcript", ({ put }) => put(perTrack)],
    [
      "a finished one",
      async ({ append, total }) => append(0, await total(), [0, 500]),
    ],
    ["an unfinished one", ({ append }) => append(0, 2500, [0, 500])],
  ])("replaces %s with the first piece of a new one", async (_, prepare) => {
    const app = await setup();
    await prepare(app);
    const replaces = (await app.state()).transcript?.createdAt;
    app.db.update(transcript).set({ createdAt: 7 }).run();

    const unknown = await app.append(0, 1000, [0], { replaces });
    expect(await errorCode(unknown)).toBe("transcript_moved_on");
    const options = { model: "Small", replaces: 7 };
    expect((await app.append(0, 1000, [100], options)).status).toBe(200);
    expect((await app.state()).transcript).toMatchObject({
      lines: 1,
      until: 1000,
      model: "Small",
    });
    expect(await app.downloadedStarts()).toEqual([100]);

    const twice = await app.append(0, 1000, [100], options);
    expect(await errorCode(twice)).toBe("transcript_moved_on");
    const end = await app.total();
    await app.append(1000, end, [1200], options);
    expect(await app.downloadedStarts()).toEqual([100, 1200]);
  });

  it("replaces an unfinished transcript with an upload", async () => {
    const { state, append, put } = await setup();
    await append(0, 1000);
    expect((await put(perTrack)).status).toBe(200);
    expect((await state()).transcript).toMatchObject({
      lines: 2,
      until: null,
      inBrowser: false,
      model: null,
    });
  });
});
