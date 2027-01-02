import { describe, expect, it } from "vitest";
import { groupOf } from "./groups";
import type { RowLookup } from "./lookups";

const item = (problem: string | null = null, matches = 0) => ({
  proposal: (problem ? "skip" : "new") as "skip" | "new",
  problem: problem ? { code: problem } : null,
  matches: Array.from({ length: matches }, (_, i) => ({
    book: { id: `${i}` },
  })),
});
const unsure = { state: "unsure" } as unknown as RowLookup;

describe("the group of an item", () => {
  it("is ready when a choice was made", () => {
    expect(groupOf(item("format_exists"), undefined, "new")).toBe("ready");
  });
  it("stays ready when a chosen item's lookup ends unsure", () => {
    expect(groupOf(item(), unsure, "new")).toBe("ready");
  });
  it("is here for a file that is in the library", () => {
    expect(groupOf(item("duplicate_file"), undefined, undefined)).toBe("here");
  });
  it("needs a decision when the book has the format already", () => {
    expect(groupOf(item("format_exists"), undefined, undefined)).toBe(
      "decision",
    );
  });
  it("is a problem for any other trouble", () => {
    expect(groupOf(item("unreadable_file"), undefined, undefined)).toBe(
      "problem",
    );
  });
  it("needs a decision for an uncertain match", () => {
    expect(groupOf(item(null, 1), undefined, undefined)).toBe("decision");
  });
  it("needs a decision when several books were found", () => {
    expect(groupOf(item(), unsure, undefined)).toBe("decision");
  });
  it("is ready otherwise, also while it is looked up", () => {
    expect(groupOf(item(), { state: "fetching" }, undefined)).toBe("ready");
    expect(groupOf(item(), undefined, undefined)).toBe("ready");
    expect(
      groupOf({ ...item(null, 1), proposal: "attach" }, undefined, undefined),
    ).toBe("ready");
  });
});
