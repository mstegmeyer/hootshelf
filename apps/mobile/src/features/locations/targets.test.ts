import { describe, expect, it } from "vitest";
import type { LocationNode } from "../../data/locations.ts";
import { directChildCount, validTargets } from "./targets.ts";

const node = (
  id: string,
  parentId: string | null,
  path: string[],
  bookCount = 0,
): LocationNode => ({
  id,
  parentId,
  name: path[path.length - 1] ?? id,
  path,
  bookCount,
});

const tree: LocationNode[] = [
  node("home", null, ["Home"], 4),
  node("living", "home", ["Home", "Living room"], 3),
  node("shelf", "living", ["Home", "Living room", "Shelf A"], 2),
  node("top", "shelf", ["Home", "Living room", "Shelf A", "Top"], 1),
  node("study", "home", ["Home", "Study"], 1),
  node("attic", null, ["Attic"], 0),
];

describe("validTargets", () => {
  it("excludes the location itself and all descendants at any depth", () => {
    expect(validTargets(tree, "living").map((n) => n.id)).toEqual([
      "home",
      "study",
      "attic",
    ]);
  });

  it("handles locations given out of tree order", () => {
    const reversed = [...tree].reverse();
    expect(validTargets(reversed, "living").map((n) => n.id)).toEqual([
      "attic",
      "study",
      "home",
    ]);
  });

  it("excludes only itself for a leaf location", () => {
    expect(validTargets(tree, "top").map((n) => n.id)).toEqual([
      "home",
      "living",
      "shelf",
      "study",
      "attic",
    ]);
  });

  it("returns all locations when excludeId is omitted", () => {
    expect(validTargets(tree).map((n) => n.id)).toEqual(tree.map((n) => n.id));
  });
});

describe("directChildCount", () => {
  it("counts only direct children, not grandchildren", () => {
    expect(directChildCount(tree, "home")).toBe(2);
    expect(directChildCount(tree, "living")).toBe(1);
    expect(directChildCount(tree, "top")).toBe(0);
    expect(directChildCount(tree, "attic")).toBe(0);
  });
});
