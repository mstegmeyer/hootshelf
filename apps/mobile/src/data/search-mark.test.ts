import { describe, expect, it } from "vitest";
import { hitMarks } from "./search-mark.ts";

describe("hitMarks", () => {
  it("highlights the hit's text in the tint", () => {
    const hit = { href: "c1.xhtml", text: { highlight: "Scrooge" } };
    expect(hitMarks(hit, "#1f6f50")).toEqual([
      {
        name: "search",
        decorations: [
          {
            id: "hit",
            locator: hit,
            style: { type: "highlight", tint: "#1f6f50" },
          },
        ],
      },
    ]);
  });

  it("still sends the group, empty, so that the old mark goes", () => {
    expect(hitMarks(null, "#1f6f50")).toEqual([
      { name: "search", decorations: [] },
    ]);
  });
});
