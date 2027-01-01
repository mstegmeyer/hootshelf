import { expect, test } from "vitest";
import { findParams, opens } from "./opens.ts";

test("a file, also with an ISBN in the address", () => {
  expect(opens({ tab: "upload", isbn: "9780306406157" })).toEqual({
    kind: "file",
  });
});

test("a card to type into for an ISBN no catalogue knew", () => {
  expect(opens({ isbn: "9780306406157" })).toEqual({
    kind: "byHand",
    values: { isbns: ["9780306406157"] },
  });
});

test("an entry of the To add list is looked up by its ISBN", () => {
  expect(opens({ entry: "3" }, "9780306406157")).toEqual({ kind: "lookup" });
});

test("and typed by hand when asked to", () => {
  expect(opens({ entry: "3", tab: "manual" }, "9780306406157")).toEqual({
    kind: "byHand",
    values: { isbns: ["9780306406157"] },
  });
});

test("a card to type into on request, with what was searched for", () => {
  expect(opens({ tab: "manual", title: "Momo" })).toEqual({
    kind: "byHand",
    values: { title: "Momo" },
  });
  expect(opens({ tab: "manual" })).toEqual({
    kind: "byHand",
    values: { title: undefined },
  });
});

test("a lookup by ISBN or title", () => {
  expect(opens({ lookupIsbn: "9780306406157" })).toEqual({ kind: "lookup" });
  expect(opens({ title: "Momo" })).toEqual({ kind: "lookup" });
});

test("never an empty card by itself: Find", () => {
  expect(opens({})).toEqual({ kind: "find" });
  expect(opens({ own: "borrowed" })).toEqual({ kind: "find" });
  // The entry has left the list.
  expect(opens({ entry: "3" })).toEqual({ kind: "find" });
});

test("Find opens with the keyboard up, unless it has words already", () => {
  expect(findParams()).toMatchObject({ search: "1" });
  expect(findParams("borrowed")).toMatchObject({
    own: "borrowed",
    search: "1",
  });
  expect(findParams(undefined, "Momo")).toEqual({ q: "Momo" });
});
