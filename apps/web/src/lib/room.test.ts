import { coverTones } from "@hootshelf/core";
import { beforeEach, expect, it } from "vitest";
import { colourRoom, roomColor } from "./room";
import { applyTheme } from "./theme";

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
      const scheme = /data-scheme="(\w+)"/.exec(selector)?.[1] ?? "";
      return {
        setAttribute: (_: string, value: string) => {
          bars[scheme] = value;
        },
      };
    },
  };
}

let doc = fakeDocument();
beforeEach(() => {
  doc = fakeDocument();
  colourRoom(null, doc);
});

it("is the deep tone of the cover, and pine without one", () => {
  expect(roomColor(tone)).toBe(coverTones(tone).deep);
  expect(roomColor(null)).toBe("#0f3529");
});

it("takes the page and the browser's bars along, and gives both back", () => {
  colourRoom(tone, doc);
  const { deep } = coverTones(tone);
  expect(doc.properties.get("--room")).toBe(deep);
  expect(doc.bars).toEqual({ light: deep, dark: deep });

  colourRoom(null, doc);
  expect(doc.properties.has("--room")).toBe(false);
  expect(doc.bars).toEqual({ light: "#eef2ec", dark: "#0b1310" });
});

it("keeps the book's colour when the appearance is changed meanwhile", () => {
  colourRoom(tone, doc);
  applyTheme("dark", doc);
  const { deep } = coverTones(tone);
  expect(doc.bars).toEqual({ light: deep, dark: deep });

  colourRoom(null, doc);
  expect(doc.bars).toEqual({ light: "#0b1310", dark: "#0b1310" });
});
