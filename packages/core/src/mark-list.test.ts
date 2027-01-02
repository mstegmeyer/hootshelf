import { describe, expect, it } from "vitest";
import { markList, startingWho } from "./mark-list.ts";

const own = (id: string, progression: number, chapter: string, more = {}) => ({
  id,
  kind: "highlight",
  format: "epub",
  found: true,
  time: null,
  locator: JSON.stringify({
    href: "book.xhtml",
    type: "application/xhtml+xml",
    title: chapter,
    locations: { progression, totalProgression: progression },
    text: { before: "", highlight: id, after: "" },
  }),
  ...more,
});
const ben = (id: string, chapter: string | null) => ({
  id,
  userId: "ben",
  chapter,
});

const mine = [
  own("late", 0.9, "Three"),
  own("early", 0.1, "One"),
  own("ribbon", 0.5, "Two", { kind: "bookmark" }),
];
const shared = [ben("ben1", "One"), ben("ben2", "Two")];
const ids = (entries: ReturnType<typeof markList>) =>
  entries.map((entry) => entry.entry.id);

describe("markList", () => {
  it("mixes mine and Ben's in the order of the book", () => {
    const list = markList(mine, shared, { who: ["me", "ben"], kind: "all" });
    expect(ids(list)).toEqual(["early", "ben1", "ribbon", "ben2", "late"]);
    expect(list[1]).toMatchObject({ who: "ben", earlier: false });
  });

  it("leaves highlights out of the bookmarks", () => {
    const list = markList(mine, shared, {
      who: ["me", "ben"],
      kind: "bookmarks",
    });
    expect(ids(list)).toEqual(["ribbon"]);
  });

  it("leaves bookmarks out of the highlights", () => {
    const list = markList(mine, shared, { who: ["me"], kind: "highlights" });
    expect(ids(list)).toEqual(["early", "late"]);
  });

  it("has Ben's only once he is chosen", () => {
    expect(ids(markList(mine, shared, { who: ["me"], kind: "all" }))).toEqual([
      "early",
      "ribbon",
      "late",
    ]);
    expect(ids(markList(mine, shared, { who: ["ben"], kind: "all" }))).toEqual([
      "ben1",
      "ben2",
    ]);
  });

  it("keeps Ben's order where his chapters are unknown", () => {
    const list = markList(mine, [ben("a", "Two"), ben("b", null)], {
      who: ["me", "ben"],
      kind: "all",
    });
    expect(ids(list)).toEqual(["early", "ribbon", "a", "b", "late"]);
  });

  it("puts those of an earlier file at the end", () => {
    const old = own("old", 0.01, "One", { found: false });
    const list = markList([...mine, old], shared, {
      who: ["me", "ben"],
      kind: "all",
    });
    expect(list.at(-1)).toMatchObject({ earlier: true, entry: { id: "old" } });
  });
});

it("starts with your own marks, and with those of others without any", () => {
  const ben = [{ id: "ben" }];
  expect(startingWho(2, ben)).toEqual(["me"]);
  expect(startingWho(0, ben)).toEqual(["ben"]);
});
