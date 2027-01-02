import { coverTones } from "@hootshelf/core";
import { beforeEach, expect, it } from "vitest";
import { colourRoom, roomColor } from "./room";
import { applyTheme, pageColors, setEdges } from "./theme";

const tone = "#8dbb55";

function fakeDocument() {
  const attributes = new Map<string, string>();
  const properties = new Map<string, string>();
  const bars: Record<string, string> = {};
  return {
    properties,
    bars,
    documentElement: {
      getAttribute: (name: string) => attributes.get(name) ?? null,
      setAttribute: (name: string, value: string) =>
        void attributes.set(name, value),
      removeAttribute: (name: string) => void attributes.delete(name),
      style: {
        setProperty: (name: string, value: string) =>
          void properties.set(name, value),
        removeProperty: (name: string) => void properties.delete(name),
      },
    },
    querySelector: (selector: string) => {
      const tag = /data-scheme="(\w+)"/.exec(selector)?.[1] ?? "frame";
      return {
        setAttribute: (_: string, value: string) => {
          bars[tag] = value;
        },
      };
    },
  };
}

let doc = fakeDocument();
beforeEach(() => {
  doc = fakeDocument();
  setEdges({ page: pageColors.ground, isFramed: false }, doc);
  colourRoom(null, doc);
});

it("is the deep tone of the cover, and pine without one", () => {
  expect(roomColor(tone)).toBe(coverTones(tone).deep);
  expect(roomColor(null)).toBe("#0f3529");
});

it("takes the page along, and gives its colour back", () => {
  colourRoom(tone, doc);
  expect(doc.properties.get("--room")).toBe(coverTones(tone).deep);
  colourRoom(null, doc);
  expect(doc.properties.has("--room")).toBe(false);
});

it("is behind the browser's bars while the frame stands there", () => {
  const { deep } = coverTones(tone);
  const { surface, ground } = pageColors;
  expect(doc.bars).toEqual({ ...ground, frame: "" });

  setEdges({ page: surface, isFramed: true }, doc);
  expect(doc.bars).toEqual({ ...surface, frame: "#0f3529" });
  colourRoom(tone, doc);
  expect(doc.bars).toEqual({ ...surface, frame: deep });

  setEdges({ page: ground, isFramed: false }, doc);
  expect(doc.bars).toEqual({ ...ground, frame: "" });
});

it("keeps the book's colour when the appearance is changed meanwhile", () => {
  setEdges({ page: pageColors.surface, isFramed: true }, doc);
  colourRoom(tone, doc);
  applyTheme("dark", doc);
  const { dark } = pageColors.surface;
  expect(doc.bars).toEqual({ light: dark, dark, frame: coverTones(tone).deep });
});
