import { describe, expect, it } from "vitest";
import {
  heldBook,
  heldCopy,
  isLastFile,
  isLeaving,
  lastToGo,
  takesBookAlong,
} from "./removal.ts";

const book = (copies: string[], files: string[] = []) => ({
  id: "book",
  copies: copies.map((id) => ({ id })),
  files: files.map((id) => ({ id })),
});

describe("the last of a book to go", () => {
  it("is its only copy", () => {
    expect(lastToGo(book(["a"]), new Set([heldCopy("a")]))).toBe("copy:a");
  });

  it("is the copy that was removed last", () => {
    const held = new Set([heldCopy("b"), heldCopy("x"), heldCopy("a")]);
    expect(lastToGo(book(["a", "b"]), held)).toBe("copy:a");
  });

  it("is none while a copy or a file stays", () => {
    const held = new Set([heldCopy("a")]);
    expect(lastToGo(book(["a", "b"]), held)).toBeUndefined();
    expect(lastToGo(book(["a"], ["f"]), held)).toBeUndefined();
  });

  it("is none of a book that has nothing", () => {
    expect(lastToGo(book([]), new Set())).toBeUndefined();
  });
});

describe("a copy that would take the book along", () => {
  it.each([
    ["is the only one", book(["a"]), [], true],
    ["is the last that is not held", book(["a", "b"]), [heldCopy("b")], true],
    ["is not one of several", book(["a", "b"]), [], false],
    ["is not one beside a file", book(["a"], ["f"]), [], false],
  ])("%s", (_, of, held, expected) => {
    expect(takesBookAlong(of, "a", new Set(held))).toBe(expected);
  });
});

describe("a file that is all a book has", () => {
  it.each([
    ["is the only one without a copy", book([], ["f"]), [], true],
    ["is left once the held copies go", book(["a"], ["f"]), ["a"], true],
    ["is not one beside a copy", book(["a", "b"], ["f"]), ["a"], false],
    ["is not one of several", book([], ["f", "g"]), [], false],
  ])("%s", (_, of, held, expected) => {
    expect(isLastFile(of, new Set(held.map(heldCopy)))).toBe(expected);
  });
});

describe("a book about to leave the library", () => {
  it.each([
    ["is held itself", heldBook("book"), true],
    ["loses its last copy", heldCopy("a"), true],
    ["has nothing held of it", heldBook("another"), false],
  ])("%s", (_, key, expected) => {
    expect(isLeaving(book(["a"]), new Set([key]))).toBe(expected);
  });
});
