import { describe, expect, it } from "vitest";
import {
  blend,
  edgeAt,
  highlightDecorations,
  highlightIdOf,
} from "./highlights.ts";

const mark = (id: string, more = {}) => ({
  id,
  kind: "highlight",
  format: "epub",
  found: true,
  colour: "green" as const,
  note: null,
  locator: JSON.stringify({ href: "one.xhtml", text: {} }),
  ...more,
});

const tints = { yellow: "#yy", green: "#gg", blue: "#bb", pink: "#pp" };

describe("highlightDecorations", () => {
  it("draws the found highlights, a noted one also underlined", () => {
    const groups = highlightDecorations(
      [
        mark("a"),
        mark("b", { note: "so" }),
        mark("c", { found: false }),
        mark("d", { kind: "bookmark", colour: null }),
      ],
      { tints, ink: "#000" },
    );
    expect(
      groups.map((group) => group.decorations.map((d) => [d.id, d.style])),
    ).toEqual([
      [
        ["a", { type: "highlight", tint: "#gg" }],
        ["b", { type: "highlight", tint: "#gg" }],
      ],
      [["b:note", { type: "underline", tint: "#000" }]],
    ]);
    expect(highlightIdOf("b:note")).toBe("b");
    expect(highlightIdOf("a")).toBe("a");
  });

  it("sends the groups when nothing is left, so that the page is cleared", () => {
    expect(highlightDecorations([], { tints, ink: "#000" })).toEqual([
      { name: "highlights", decorations: [] },
      { name: "highlight-notes", decorations: [] },
    ]);
  });
});

describe("edgeAt", () => {
  it("is where Readium turns pages: 30 % of the width, at least 80", () => {
    expect(edgeAt(100, 400)).toBe("left");
    expect(edgeAt(200, 400)).toBeNull();
    expect(edgeAt(300, 400)).toBe("right");
    expect(edgeAt(79, 200)).toBe("left");
  });
});

describe("blend", () => {
  it("is the colour a see-through one would give over the paper", () => {
    expect(blend("#000000", "#ffffff", 0.3)).toBe("#b3b3b3");
  });
});
