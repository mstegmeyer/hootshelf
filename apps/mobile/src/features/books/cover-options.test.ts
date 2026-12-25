import { describe, expect, test } from "vitest";
import { coverOptions } from "./cover-options.ts";

const item = (url: string, sameEdition: boolean) => ({ url, sameEdition });
const items = [item("a", true), item("b", false), item("c", true)];
const keys = (options: { key: string }[]) => options.map(({ key }) => key);

describe("the covers to choose from", () => {
  test("lists the current cover and your image before your edition's", () => {
    const { yours, others } = coverOptions({
      items,
      hasCurrent: true,
      currentUrl: null,
      own: "file:///own.jpg",
      failed: [],
    });
    expect(keys(yours)).toEqual(["current", "file:///own.jpg", "a", "c"]);
    expect(keys(others)).toEqual(["b"]);
  });

  test("shows the suggested cover once, and no failed one", () => {
    const { yours, others } = coverOptions({
      items,
      hasCurrent: true,
      currentUrl: "a",
      own: null,
      failed: ["b"],
    });
    expect(keys(yours)).toEqual(["current", "c"]);
    expect(others).toEqual([]);
  });

  test("has no current cover for a book without one", () => {
    const { yours } = coverOptions({
      items: [],
      hasCurrent: false,
      currentUrl: null,
      own: null,
      failed: [],
    });
    expect(yours).toEqual([]);
  });
});
