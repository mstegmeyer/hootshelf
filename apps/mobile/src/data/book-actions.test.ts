import { describe, expect, test } from "vitest";
import { headerActions, missingItems } from "./book-actions.ts";

const iPhone = { opensPdf: true };
const android = { opensPdf: false };

const epub = { id: "epub", format: "epub" as const, isProtected: false };
const lockedEpub = { ...epub, id: "locked", isProtected: true };
const pdf = { id: "pdf", format: "pdf" as const, isProtected: false };
const audio = { id: "audio", format: "audio" as const, isProtected: false };

describe("the actions under a book's header", () => {
  test("offer nothing for a book without files", () => {
    expect(headerActions([], iPhone)).toEqual({ listen: null, read: null });
  });

  test("offer listening to an audiobook-only book", () => {
    expect(headerActions([audio], android)).toEqual({
      listen: audio,
      read: null,
    });
  });

  test("read the EPUB when there is a PDF too", () => {
    expect(headerActions([pdf, epub], iPhone).read).toBe(epub);
    expect(headerActions([pdf, epub], android).read).toBe(epub);
  });

  test("read a PDF only where PDFs open", () => {
    expect(headerActions([pdf], iPhone).read).toBe(pdf);
    expect(headerActions([pdf], android).read).toBe(null);
  });

  test("pass over a copy-protected EPUB", () => {
    expect(headerActions([lockedEpub], iPhone).read).toBe(null);
    expect(headerActions([lockedEpub, pdf], iPhone).read).toBe(pdf);
  });

  test("offer both for a book with an e-book and an audiobook", () => {
    expect(headerActions([audio, epub, pdf], iPhone)).toEqual({
      listen: audio,
      read: epub,
    });
  });
});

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
    expect(missingItems({ copies: [copy], files: [lockedEpub] })).toEqual([]);
    expect(missingItems({ copies: [], files: [pdf] })).toEqual(["copy"]);
  });

  test("never asks for an audiobook, which the phone cannot add", () => {
    expect(missingItems({ copies: [copy], files: [epub] })).toEqual([]);
  });
});
