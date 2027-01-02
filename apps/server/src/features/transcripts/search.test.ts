import { existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Worker } from "node:worker_threads";
import { writeWebVtt } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { audioChapter, book } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { copyFixture } from "../../test/audio.ts";
import { endLineSearch, findLines } from "./line-search-thread.ts";

vi.mock("./line-search-thread.ts", { spy: true });

type Hit = {
  bookId: string;
  fileId: string;
  title: string;
  authors: string[];
  coverUrl: string | null;
  sha256: string;
  start: number;
  text: string;
  chapter: { index: number; title: string } | null;
};

const vtt = (...lines: [number, string][]) =>
  writeWebVtt(
    lines.map(([start, text]) => ({ start, end: start + 400, text })),
  );

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();

  const imported = async (name: string, fixtures: [string, string][]) => {
    for (const [fixture, to] of fixtures) {
      copyFixture(fixture, join(app.audiobookDir, "_import", to));
    }
    return app.startUpload(token, { import: name });
  };

  const post = async <T>(path: string, body: unknown) => {
    const res = await app.request(`/api/v1${path}`, {
      method: "POST",
      token,
      body,
    });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await res.json()) as T;
  };

  const addBook = async (body: object) => {
    const { id, files } = await post<{ id: string; files: { id: string }[] }>(
      "/books",
      body,
    );
    return { id, fileId: files[0]?.id ?? "" };
  };

  const transcribe = async (
    fileId: string,
    files: { name: string; text: string }[],
  ) => {
    const url = `/api/v1/files/${fileId}/transcript`;
    const state = await app.request(url, { token });
    const { createdAt } = (await state.json()) as { createdAt: number };
    const res = await app.request(url, {
      method: "PUT",
      token,
      body: { createdAt, files },
    });
    expect(res.status).toBe(200);
  };

  const shelf = await post<{ id: string }>("/locations", { name: "Shelf" });
  const winter = await addBook({
    title: "Winter",
    authors: ["Ada Author"],
    seriesName: "Seasons",
    upload: await imported("Winter", [
      ["01 one.mp3", "Winter/01 one.mp3"],
      ["02 two.mp3", "Winter/02 two.mp3"],
    ]),
  });
  await post(`/books/${winter.id}/copies`, { locationId: shelf.id });
  const alpen = await addBook({
    title: "Alpen",
    authors: ["Bo Writer"],
    upload: await imported("Alpen.m4b", [["book.m4b", "Alpen.m4b"]]),
  });

  const search = async (params: Record<string, string>) => {
    const res = await app.request(
      `/api/v1/transcripts/search?${new URLSearchParams(params)}`,
      { token },
    );
    expect(res.status).toBe(200);
    return ((await res.json()) as { items: Hit[] }).items;
  };
  const found = async (params: Record<string, string>) =>
    (await search(params)).map(({ title, text }) => [title, text]);

  const transcribeWinter = () =>
    transcribe(winter.fileId, [
      { name: "01 - One.vtt", text: vtt([500, "Tiefer Schnee ab hier."]) },
      { name: "02 - Two.vtt", text: vtt([500, "Noch mehr tiefer Schnee."]) },
    ]);
  const transcribeAlpen = () =>
    transcribe(alpen.fileId, [
      { name: "a.vtt", text: vtt([1000, "Da lag tiefer Schnee."]) },
    ]);

  return {
    ...app,
    token,
    shelf,
    winter,
    alpen,
    search,
    found,
    transcribeWinter,
    transcribeAlpen,
    transcribe,
    imported,
  };
}

async function setupBoth() {
  const app = await setup();
  await app.transcribeWinter();
  await app.transcribeAlpen();
  return app;
}

const all = [
  ["Alpen", "Da lag tiefer Schnee."],
  ["Winter", "Tiefer Schnee ab hier."],
  ["Winter", "Noch mehr tiefer Schnee."],
];
const winterOnly = all.slice(1);

describe("transcript search", () => {
  it("lists hits by book title, then by time", async () => {
    const { search, found, alpen } = await setupBoth();
    expect(await found({ q: "tiefer schnee" })).toEqual(all);
    expect(await found({ q: "tiefer schnee", limit: "1" })).toEqual([all[0]]);
    expect((await search({ q: "tiefer schnee" }))[0]).toMatchObject({
      bookId: alpen.id,
      fileId: alpen.fileId,
      authors: ["Bo Writer"],
      coverUrl: null,
      start: 1000,
    });
  });

  it("gives the cover's address as the book has it", async () => {
    const { db, request, token, search, alpen } = await setupBoth();
    db.update(book)
      .set({ coverPath: "a.jpg", coverTone: "#d4321f" })
      .where(eq(book.id, alpen.id))
      .run();
    const res = await request(`/api/v1/books/${alpen.id}`, { token });
    const { coverUrl } = (await res.json()) as { coverUrl: string };
    expect(coverUrl).toMatch(/&c=d4321f$/);
    expect((await search({ q: "lag" }))[0]?.coverUrl).toBe(coverUrl);
  });

  it("puts closer hits first, whatever the title", async () => {
    const { found, winter, alpen, transcribe } = await setup();
    await transcribe(alpen.fileId, [
      {
        name: "a.vtt",
        text: vtt([1000, "Im tiefen Schnee."], [2000, "Schnee, tiefer."]),
      },
    ]);
    await transcribe(winter.fileId, [
      { name: "w.vtt", text: vtt([1000, "Tiefer Schnee."]) },
    ]);
    expect(await found({ q: "tiefer schnee" })).toEqual([
      ["Winter", "Tiefer Schnee."],
      ["Alpen", "Schnee, tiefer."],
      ["Alpen", "Im tiefen Schnee."],
    ]);
  });

  it("finds a line of one audiobook among many in another", async () => {
    const { found, winter, alpen, transcribe } = await setup();
    const rain = Array.from({ length: 120 }, (_, i): [number, string] => [
      i * 10,
      "Regen",
    ]);
    await transcribe(alpen.fileId, [{ name: "a.vtt", text: vtt(...rain) }]);
    await transcribe(winter.fileId, [
      { name: "w.vtt", text: vtt([1000, "Regen hier."]) },
    ]);
    expect(await found({ q: "regen", fileId: winter.fileId })).toEqual([
      ["Winter", "Regen hier."],
    ]);
  });

  it("asks no thread while there is no transcript", async () => {
    const { found } = await setup();
    vi.mocked(findLines).mockClear();
    expect(await found({ q: "tiefer schnee" })).toEqual([]);
    expect(findLines).not.toHaveBeenCalled();
  });

  it("names the audio a line was found in, as its lines do", async () => {
    const { request, token, winter, search } = await setupBoth();
    const res = await request(
      `/api/v1/files/${winter.fileId}/transcript/lines`,
      { token },
    );
    const { sha256 } = (await res.json()) as { sha256: string };
    const hits = await search({ q: "tiefer schnee", fileId: winter.fileId });
    expect(hits.map((hit) => hit.sha256)).toEqual([sha256, sha256]);
  });

  it("names the chapter a line is in", async () => {
    const { db, request, token, winter, search } = await setupBoth();
    const res = await request(`/api/v1/files/${winter.fileId}/tracks`, {
      token,
    });
    const { chapters } = (await res.json()) as {
      chapters: { title: string }[];
    };
    const hits = await search({ q: "noch mehr" });
    expect(hits[0]?.chapter).toEqual({ index: 1, title: chapters[1]?.title });

    db.delete(audioChapter).run();
    expect((await search({ q: "noch mehr" }))[0]?.chapter).toBeNull();
  });

  it("searches one audiobook", async () => {
    const { found, winter } = await setupBoth();
    const hits = await found({ q: "tiefer schnee", fileId: winter.fileId });
    expect(hits).toEqual(winterOnly);
  });

  it("takes the Library's filters", async () => {
    const { found, shelf, request, token, winter } = await setupBoth();
    const res = await request(`/api/v1/books/${winter.id}`, { token });
    const { series } = (await res.json()) as { series: { id: string } };
    for (const filter of [
      { format: "print" },
      { series: series.id },
      { locationId: shelf.id },
    ] as Record<string, string>[]) {
      expect(await found({ q: "tiefer schnee", ...filter })).toEqual(
        winterOnly,
      );
    }
  });

  it("searches nothing below three letters", async () => {
    const { found } = await setupBoth();
    expect(await found({ q: "ab" })).toEqual([]);
  });

  it("finds a transcript uploaded after the first search", async () => {
    const { found, transcribeWinter, transcribeAlpen } = await setup();
    await transcribeWinter();
    expect(await found({ q: "tiefer schnee" })).toEqual(winterOnly);
    await transcribeAlpen();
    expect(await found({ q: "tiefer schnee" })).toEqual(all);
  });

  it("forgets the lines of audio that was replaced", async () => {
    const { found, request, token, alpen, imported } = await setupBoth();
    expect(await found({ q: "da lag" })).toHaveLength(1);
    const res = await request(`/api/v1/books/${alpen.id}/files`, {
      method: "POST",
      token,
      body: {
        upload: await imported("New.mp3", [["chaptered.mp3", "New.mp3"]]),
        replace: true,
      },
    });
    expect(res.status).toBe(201);
    expect(await found({ q: "da lag" })).toEqual([]);
  });

  it("leaves nothing in the write-ahead log", async () => {
    const { db, paths, found } = await setupBoth();
    expect(await found({ q: "tiefer schnee" })).toEqual(all);
    await endLineSearch();
    db.$client.close();
    expect(existsSync(join(paths.dataDir, "library.db-wal"))).toBe(false);
  });
});

describe("the search's thread", () => {
  const search = { words: ["schnee"], transcripts: null, limit: 20 };
  const databaseOf = ({ db }: { db: { $client: { name: string } } }) =>
    db.$client.name;

  it("starts anew after it died in the middle of a search", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const file = databaseOf(await setupBoth());
    // A quote, which no word has, is a syntax error to the index.
    const broken = findLines(file, { ...search, words: ['a"bc'] });
    const next = findLines(file, search);
    await expect(broken).rejects.toMatchObject({
      status: 500,
      code: "internal",
    });
    await expect(next).resolves.toHaveLength(3);
    errors.mockRestore();
  });

  it("fails a search after 30 seconds and runs the next", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const file = databaseOf(await setupBoth());
    await findLines(file, search);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const slow = findLines(file, search);
    const failed = expect(slow).rejects.toMatchObject({
      status: 500,
      code: "internal",
    });
    // A step, in which its turn begins and the thread gets it.
    await null;
    vi.advanceTimersByTime(30_000);
    vi.useRealTimers();
    await failed;
    await expect(findLines(file, search)).resolves.toHaveLength(3);
    errors.mockRestore();
  });

  it("is ended only once every thread it ended is gone", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const file = databaseOf(await setupBoth());
    // Earlier tests left a thread; the first one ended below is this test's.
    await endLineSearch();
    // The first thread to be ended takes until it is released.
    const release = Promise.withResolvers<void>();
    const terminate = Worker.prototype.terminate;
    const slowly = vi
      .spyOn(Worker.prototype, "terminate")
      .mockImplementationOnce(async function (this: Worker) {
        const code = await terminate.call(this);
        await release.promise;
        return code;
      });
    await expect(
      findLines(file, { ...search, words: ['a"bc'] }),
    ).rejects.toMatchObject({ status: 500 });
    await findLines(file, search);
    let ended = false;
    const end = endLineSearch().then(() => {
      ended = true;
    });
    await sleep(200);
    expect(ended).toBe(false);
    release.resolve();
    await end;
    slowly.mockRestore();
    errors.mockRestore();
  });

  it("fails the searches in line when it is ended, not later ones", async () => {
    const app = await setupBoth();
    const file = databaseOf(app);
    await findLines(file, search);
    const atWork = findLines(file, search);
    // A step, in which its turn begins and the thread gets it.
    await null;
    const inLine = findLines(file, search);
    const failed = Promise.all(
      [atWork, inLine].map((asked) =>
        expect(asked).rejects.toMatchObject({ status: 503 }),
      ),
    );
    const ended = endLineSearch();
    const later = findLines(file, search);
    await Promise.all([ended, failed]);
    await expect(later).resolves.toHaveLength(3);
  });
});
