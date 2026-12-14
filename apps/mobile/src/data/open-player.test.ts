import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { getAudiobook } from "./audiobooks.ts";
import { declineDownload, recordDownload } from "./downloads.ts";
import {
  forgetOpenPlayer,
  type OpenPlayer,
  openPlayerToRestore,
  parseOpenPlayer,
  rememberOpenPlayer,
  storedOpenPlayer,
} from "./open-player.ts";
import { setting } from "./schema.ts";
import { wipe } from "./sync.ts";
import {
  addAudiobooks,
  buildLibrary,
  localCopy,
  ok,
  pullInto,
} from "./test/fixture.ts";

const open: OpenPlayer = {
  book: {
    id: "book-1",
    title: "Momo",
    authors: ["Michael Ende"],
    thumbnailUrl: "/api/v1/books/book-1/cover?size=thumb",
  },
  fileId: "file-1",
};

test("reads a stored open audiobook back", () => {
  expect(parseOpenPlayer(JSON.stringify(open))).toEqual(open);
  const noCover = { ...open, book: { ...open.book, thumbnailUrl: null } };
  expect(parseOpenPlayer(JSON.stringify(noCover))).toEqual(noCover);
});

test("drops what it does not need", () => {
  const extra = { ...open, time: 5, book: { ...open.book, pageCount: 3 } };
  expect(parseOpenPlayer(JSON.stringify(extra))).toEqual(open);
});

test("rejects a malformed value", () => {
  const book = open.book;
  for (const stored of [
    null,
    "",
    "not json",
    "null",
    "[]",
    '"player"',
    JSON.stringify({ fileId: "file-1" }),
    JSON.stringify({ book, fileId: "" }),
    JSON.stringify({ book, fileId: 3 }),
    JSON.stringify({ book: { ...book, id: "" }, fileId: "file-1" }),
    JSON.stringify({ book: { ...book, title: 3 }, fileId: "file-1" }),
    JSON.stringify({ book: { ...book, authors: "Ende" }, fileId: "file-1" }),
    JSON.stringify({ book: { ...book, authors: [1] }, fileId: "file-1" }),
    JSON.stringify({ book: { ...book, thumbnailUrl: 1 }, fileId: "file-1" }),
    JSON.stringify({
      book: { id: "book-1", title: "Momo", authors: [] },
      fileId: "file-1",
    }),
  ]) {
    expect(parseOpenPlayer(stored), String(stored)).toBe(null);
  }
});

test("keeps the open audiobook until it is forgotten", () => {
  const db = localCopy();
  expect(storedOpenPlayer(db)).toBe(null);
  rememberOpenPlayer(db, open);
  expect(storedOpenPlayer(db)).toEqual(open);
  const other = { ...open, fileId: "file-2" };
  rememberOpenPlayer(db, other);
  expect(storedOpenPlayer(db)).toEqual(other);
  forgetOpenPlayer(db);
  expect(storedOpenPlayer(db)).toBe(null);
});

test("forgets a malformed entry instead of restoring it", () => {
  const db = localCopy();
  db.insert(setting).values({ key: "player.open", value: "not json" }).run();
  expect(openPlayerToRestore(db)).toBe(null);
  expect(db.select().from(setting).all()).toEqual([]);
});

test("the open audiobook is gone after signing out", () => {
  const db = localCopy();
  rememberOpenPlayer(db, open);
  wipe(db);
  expect(storedOpenPlayer(db)).toBe(null);
});

async function setup() {
  const server = createTestApp();
  const library = await buildLibrary(server);
  const added = await addAudiobooks(server, library);
  const { api } = library.admin;
  const db = localCopy();
  await pullInto(db, api);
  const bookId = added.only;
  const detail = await ok(api.books[":id"].$get({ param: { id: bookId } }));
  const file = detail.files.find((f) => f.format === "audio");
  if (!file) throw new Error("the fixture lost an audiobook");
  const line = getAudiobook(db, file.id);
  if (!line) throw new Error("the copy lost an audiobook");
  const target = {
    fileId: file.id,
    bookId,
    format: "audio" as const,
    size: file.size,
  };
  const entry: OpenPlayer = {
    book: {
      id: bookId,
      title: detail.title,
      authors: detail.authors,
      thumbnailUrl: null,
    },
    fileId: file.id,
  };
  return { db, api, target, entry, otherBookId: added.withPdf };
}

test("restores a downloaded audiobook of the library", async () => {
  const { db, target, entry } = await setup();
  recordDownload(db, { ...target, how: "hand" });
  rememberOpenPlayer(db, entry);
  expect(openPlayerToRestore(db)).toEqual(entry);
  expect(storedOpenPlayer(db)).toEqual(entry);
});

test("forgets an audiobook no longer on the device", async () => {
  const { db, target, entry } = await setup();
  rememberOpenPlayer(db, entry);
  expect(openPlayerToRestore(db)).toBe(null);
  expect(storedOpenPlayer(db)).toBe(null);

  declineDownload(db, target);
  rememberOpenPlayer(db, entry);
  expect(openPlayerToRestore(db)).toBe(null);
  expect(storedOpenPlayer(db)).toBe(null);
});

test("forgets an entry naming the file under another book", async () => {
  const { db, target, entry, otherBookId } = await setup();
  recordDownload(db, { ...target, how: "hand" });
  rememberOpenPlayer(db, {
    ...entry,
    book: { ...entry.book, id: otherBookId },
  });
  expect(openPlayerToRestore(db)).toBe(null);
  expect(storedOpenPlayer(db)).toBe(null);
});

test("forgets an audiobook deleted on the server", async () => {
  const { db, api, target, entry } = await setup();
  recordDownload(db, { ...target, how: "hand" });
  rememberOpenPlayer(db, entry);
  await ok(api.files[":fileId"].$delete({ param: { fileId: target.fileId } }));
  await pullInto(db, api);
  expect(openPlayerToRestore(db)).toBe(null);
  expect(storedOpenPlayer(db)).toBe(null);
});
