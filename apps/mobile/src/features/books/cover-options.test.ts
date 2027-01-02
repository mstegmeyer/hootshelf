import { describe, expect, test } from "vitest";
import { coverOptions } from "./cover-options.ts";

const item = (url: string, sameEdition: boolean) => ({ url, sameEdition });
const items = [item("a", true), item("b", false), item("c", true)];
const keys = (options: { key: string }[]) => options.map(({ key }) => key);

describe("the covers to choose from", () => {
  test("lists the current cover first and your own picture apart, at the end", () => {
    const { yours, others, own } = coverOptions({
      items,
      currentUrl: null,
      own: "file:///own.jpg",
      failed: [],
    });
    expect(keys(yours)).toEqual(["current", "a", "c"]);
    expect(keys(others)).toEqual(["b"]);
    expect(own).toEqual({ key: "file:///own.jpg", kind: "own" });
  });

  test("shows the suggested cover once, and no failed one", () => {
    const { yours, others } = coverOptions({
      items,
      currentUrl: "a",
      own: null,
      failed: ["b"],
    });
    expect(keys(yours)).toEqual(["current", "c"]);
    expect(others).toEqual([]);
  });

  test("has a first place also without a cover, to take a tried one off", () => {
    const { yours } = coverOptions({
      items: [],
      currentUrl: null,
      own: null,
      failed: [],
    });
    expect(keys(yours)).toEqual(["current"]);
  });
});
