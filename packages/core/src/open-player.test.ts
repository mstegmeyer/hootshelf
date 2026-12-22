import { expect, test } from "vitest";
import { parseOpenPlayer as parse } from "./open-player.ts";

const parseOpenPlayer = (stored: string | null) =>
  parse(stored, "thumbnailUrl");

const open = {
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
    JSON.stringify({ book: { ...book, id: 1 }, fileId: "file-1" }),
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
