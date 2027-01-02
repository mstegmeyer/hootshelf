import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { getAudiobook } from "./audiobooks.ts";
import { recordDownload } from "./downloads.ts";
import {
  addAudiobooks,
  buildLibrary,
  localCopy,
  ok,
  pullInto,
} from "./test/fixture.ts";
import {
  isInPlayedAudio,
  latestLines,
  linesFor,
  type TranscriptLines,
} from "./transcripts.ts";

const baseUrl = "http://192.168.1.2:3000";

/** An audiobook in the local copy, and what a phone and a computer do with its transcript. */
async function setup() {
  const testApp = createTestApp();
  const library = await buildLibrary(testApp);
  const added = await addAudiobooks(testApp, library);
  const { api, token } = library.admin;
  const db = localCopy();
  await pullInto(db, api);
  const bookId = Object.values(added)[0] ?? "";
  const detail = await ok(api.books[":id"].$get({ param: { id: bookId } }));
  const fileId = detail.files.find((f) => f.format === "audio")?.id ?? "";
  const transcript = api.files[":fileId"].transcript;
  const param = { fileId };
  const requests: string[] = [];
  const server = {
    baseUrl,
    token,
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(
        new URL(request.url).pathname.replace(/^.*\/transcript/, ""),
      );
      return testApp.app.request(request);
    },
  };
  return {
    db,
    bookId,
    fileId,
    audio: getAudiobook(db, fileId)?.sha256 ?? "",
    server,
    requests,
    latest: (kept: TranscriptLines | null = null, time?: number) =>
      latestLines(server, fileId, kept, time),
    transcribe: async (from: number, to: number) => {
      const { createdAt } = await ok(transcript.$get({ param }));
      const lines = [{ start: from, end: to, text: `from ${from}` }];
      await ok(
        transcript.lines.$post({ param, json: { createdAt, from, to, lines } }),
      );
    },
    removeTranscript: () => transcript.$delete({ param, query: {} }),
  };
}

const linesOf = (answer: Awaited<ReturnType<typeof latestLines>>) => {
  if (typeof answer === "string") throw new Error(`no lines: ${answer}`);
  return answer;
};

test("gets the lines of the audio on the phone", async () => {
  const { latest, transcribe, audio } = await setup();
  await transcribe(0, 1000);
  expect(linesOf(await latest())).toEqual({
    sha256: audio,
    createdAt: expect.any(Number),
    until: 1000,
    inBrowser: true,
    lines: [{ start: 0, end: 1000, text: "from 0" }],
  });
});

test("asks for the lines again only when there are others", async () => {
  const { latest, transcribe, requests } = await setup();
  await transcribe(0, 1000);
  const kept = linesOf(await latest());
  requests.length = 0;
  expect(await latest(kept)).toBe("same");
  expect(requests).toEqual([""]);

  await transcribe(1000, 1500);
  expect(linesOf(await latest(kept)).lines).toHaveLength(2);
});

test("tells an audiobook without a transcript from a server that does not answer", async () => {
  const { latest, transcribe, removeTranscript, server, fileId } =
    await setup();
  expect(await latest()).toBe("none");
  await transcribe(0, 1000);
  const kept = linesOf(await latest());
  await removeTranscript();
  expect(await latest(kept)).toBe("none");

  const answers: [string, () => Promise<Response>][] = [
    ["no connection", () => Promise.reject(new Error("offline"))],
    ["a broken server", async () => new Response("", { status: 502 })],
    ["an ended session", async () => new Response("{}", { status: 401 })],
    ["a sign-in page", async () => new Response("<html>")],
    [
      "a proxy whose server restarts",
      async () => new Response("404 page not found", { status: 404 }),
    ],
  ];
  for (const [name, fetch] of answers) {
    expect(await latestLines({ ...server, fetch }, fileId, kept), name).toBe(
      "unknown",
    );
  }
});

test("gets the new lines of a growing transcript only for someone who is there", async () => {
  const { latest, transcribe, requests } = await setup();
  await transcribe(0, 1000);
  const kept = linesOf(await latest());
  await transcribe(1000, 1500);
  requests.length = 0;
  expect(await latest(kept, 4000)).toBe("same");
  expect(requests).toEqual([""]);
  expect(linesOf(await latest(kept, 1200)).lines).toHaveLength(2);
});

test("keeps lines only with the audio they were made for", async () => {
  const { latest, transcribe, audio } = await setup();
  await transcribe(0, 1000);
  const lines = linesOf(await latest());
  const text = JSON.stringify(lines);
  expect(linesFor(text, audio)).toEqual(lines);
  expect(linesFor(text, "another")).toBe(null);
  expect(linesFor(text.slice(0, 40), audio)).toBe(null);
  expect(linesFor("null", audio)).toBe(null);
});

test("knows whether a found line is in the audio that plays", async () => {
  const { db, bookId, fileId, audio } = await setup();
  const fits = (sha256?: string) => isInPlayedAudio(db, { fileId, sha256 });
  expect(fits(audio)).toBe(true);
  expect(fits("replaced since the last sync")).toBe(false);

  const copy = { fileId, bookId, format: "audio", size: 1 } as const;
  recordDownload(db, { ...copy, sha256: "older", how: "hand" });
  expect(fits(audio)).toBe(false);
  expect(fits("older")).toBe(true);
  recordDownload(db, { ...copy, sha256: audio, how: "hand" });
  expect(fits(audio)).toBe(true);
});

test("takes a line of a server that does not name its audio for one of the latest", async () => {
  const { db, bookId, fileId } = await setup();
  expect(isInPlayedAudio(db, { fileId })).toBe(true);
  const copy = { fileId, bookId, format: "audio", size: 1 } as const;
  recordDownload(db, { ...copy, sha256: "older", how: "hand" });
  expect(isInPlayedAudio(db, { fileId })).toBe(false);
});
