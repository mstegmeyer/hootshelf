import { describe, expect, test } from "vitest";
import { catalogueAsk } from "./catalogue-ask.ts";

describe("catalogueAsk", () => {
  test("asks for an ISBN at once, for words after a rest", () => {
    expect(catalogueAsk("978-0-441-01359-3")).toEqual({
      kind: "isbn",
      value: "9780441013593",
      restMs: 0,
    });
    expect(catalogueAsk(" dun ")).toEqual({
      kind: "title",
      value: "dun",
      restMs: 600,
    });
    expect(catalogueAsk("dun", 500)?.restMs).toBe(500);
  });

  test("asks nothing under three letters", () => {
    expect(catalogueAsk("du")).toBeNull();
    expect(catalogueAsk("   ")).toBeNull();
  });
});
