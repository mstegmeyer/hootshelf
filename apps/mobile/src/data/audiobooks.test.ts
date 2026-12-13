import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { getAudiobook } from "./audiobooks.ts";
import {
  addAudiobooks,
  buildLibrary,
  localCopy,
  ok,
  pullInto,
} from "./test/fixture.ts";

test("an audiobook's tracks and chapters equal the API's", async () => {
  const server = createTestApp();
  const library = await buildLibrary(server);
  const added = await addAudiobooks(server, library);
  const { api } = library.admin;
  const db = localCopy();
  await pullInto(db, api);

  let checked = 0;
  for (const bookId of Object.values(added)) {
    const detail = await ok(api.books[":id"].$get({ param: { id: bookId } }));
    const file = detail.files.find((f) => f.format === "audio");
    if (!file) throw new Error("the fixture lost an audiobook");
    const remote = await ok(
      api.files[":fileId"].tracks.$get({ param: { fileId: file.id } }),
    );
    const local = getAudiobook(db, file.id);
    expect(local).not.toBe(null);
    expect(local?.fileId).toBe(remote.fileId);
    expect(local?.bookId).toBe(remote.bookId);
    expect(local?.duration).toBe(remote.duration);
    expect(local?.size).toBe(file.size);
    expect(
      local?.tracks.map(({ position, title, duration, size }) => ({
        position,
        title,
        duration,
        size,
      })),
    ).toEqual(
      remote.tracks.map(({ position, title, duration, size }) => ({
        position,
        title,
        duration,
        size,
      })),
    );
    expect(local?.tracks.map((t) => t.ext)).toEqual(
      remote.tracks.map(() => "mp3"),
    );
    expect(local?.chapters).toEqual(remote.chapters);
    checked += remote.tracks.length;
  }
  expect(checked).toBeGreaterThan(1);
});

test("knows no audiobook for another file", () => {
  expect(getAudiobook(localCopy(), "nothing")).toBe(null);
});
