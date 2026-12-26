import { join } from "node:path";
import { readWebVtt, writeWebVtt } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { audioTrack, bookFile } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";

type State = {
  createdAt: number;
  tracks: { name: string; duration: number }[];
  transcript: { createdAt: number; lines: number } | null;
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
    downloadedStarts,
    replaceAudio,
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
});
