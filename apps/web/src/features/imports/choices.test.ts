import { describe, expect, it } from "vitest";
import {
  type Choice,
  choicesOf,
  type Option,
  proposedOption,
  runImport,
} from "./choices";

const items = [
  { key: "a.epub", proposal: "new" as const, bookId: null },
  { key: "b.epub", proposal: "attach" as const, bookId: "book-1" },
  { key: "c.epub", proposal: "skip" as const, bookId: null },
];

describe("the import's choices", () => {
  it("start as the server proposes", () => {
    expect(items.map(proposedOption)).toEqual(["new", "attach:book-1", "skip"]);
    expect(choicesOf(items, new Map())).toEqual([
      { key: "a.epub", action: "new" },
      { key: "b.epub", action: "attach", bookId: "book-1" },
    ]);
  });

  it("follow what the user chose", () => {
    const chosen = new Map<string, Option>([
      ["a.epub", "skip"],
      ["b.epub", "new"],
      ["c.epub", "attach:book-2"],
    ]);
    expect(choicesOf(items, chosen)).toEqual([
      { key: "b.epub", action: "new" },
      { key: "c.epub", action: "attach", bookId: "book-2" },
    ]);
  });
});

describe("running the import", () => {
  const choices: Choice[] = [
    { key: "a", action: "new" },
    { key: "b", action: "new" },
    { key: "c", action: "new" },
  ];

  it("sends one choice after another and counts them", async () => {
    const seen: [string, number][] = [];
    const finished = await runImport(
      choices,
      async (choice) => choice.key,
      (key, done) => seen.push([key, done]),
      () => false,
    );
    expect(finished).toBe(true);
    expect(seen).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);
  });

  it("stops before the next choice", async () => {
    let stop = false;
    const sent: string[] = [];
    const finished = await runImport(
      choices,
      async (choice) => {
        sent.push(choice.key);
        stop = true;
      },
      () => {},
      () => stop,
    );
    expect(finished).toBe(false);
    expect(sent).toEqual(["a"]);
  });
});
