import { describe, expect, test } from "vitest";
import { missingItems } from "./book-actions.ts";

const epub = { format: "epub" as const };
const pdf = { format: "pdf" as const };
const audio = { format: "audio" as const };

describe("what a book's page offers to add", () => {
  const copy = { id: "copy" };

  test("asks for a copy and an e-book for an audiobook-only book", () => {
    expect(missingItems({ copies: [], files: [audio] })).toEqual([
      "copy",
      "ebook",
    ]);
  });

  test("asks for an e-book when the book has only copies", () => {
    expect(missingItems({ copies: [copy], files: [] })).toEqual(["ebook"]);
  });

  test("counts an e-book that does not open here as there", () => {
    expect(missingItems({ copies: [copy], files: [epub] })).toEqual([]);
    expect(missingItems({ copies: [], files: [pdf] })).toEqual(["copy"]);
  });

  test("never asks for an audiobook, which the phone cannot add", () => {
    expect(missingItems({ copies: [copy], files: [epub] })).toEqual([]);
  });
});
