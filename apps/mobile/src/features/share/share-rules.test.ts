import { expect, test } from "vitest";
import { byHandAfter, searchUnreachable } from "./share-rules.ts";

const unknown = { isbn13: "9780306406157", unknown: true };

test("the card typed into keeps the ISBN that was looked up", () => {
  expect(byHandAfter(unknown)).toEqual({ kind: "by-hand", ...unknown });
  expect(byHandAfter()).toEqual({ kind: "by-hand", unknown: false });
});

test("an ISBN can be kept for later where the title search is out of reach", () => {
  expect(searchUnreachable(unknown)).toEqual({
    kind: "keep",
    isbn13: unknown.isbn13,
  });
  expect(searchUnreachable()).toEqual({ kind: "offline-no-isbn" });
});
