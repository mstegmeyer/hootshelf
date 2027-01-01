import { expect, it } from "vitest";
import {
  applyTheme,
  parseTheme,
  saveTheme,
  storedTheme,
  themeAttribute,
  themeColorTags,
} from "./theme";

it("falls back to Automatic for anything that is not a choice", () => {
  expect(parseTheme("dark")).toBe("dark");
  expect(parseTheme("light")).toBe("light");
  expect(parseTheme("sepia")).toBe("auto");
  expect(parseTheme(null)).toBe("auto");
});

it("sets an attribute only for an explicit choice", () => {
  expect(themeAttribute("auto")).toBeNull();
  expect(themeAttribute("dark")).toBe("dark");
});

it("keeps the browser bar colours in step with the choice", () => {
  expect(themeColorTags("auto")).toEqual({ light: "#eef2ec", dark: "#0b1310" });
  expect(themeColorTags("dark")).toEqual({ light: "#0b1310", dark: "#0b1310" });
  expect(themeColorTags("light")).toEqual({
    light: "#eef2ec",
    dark: "#eef2ec",
  });
});

function fakeDocument() {
  const attributes = new Map<string, string>();
  const metas = new Map<string, Map<string, string>>([
    ['meta[name="theme-color"][data-scheme="light"]', new Map()],
    ['meta[name="theme-color"][data-scheme="dark"]', new Map()],
  ]);
  return {
    attributes,
    metas,
    documentElement: {
      getAttribute: (n: string) => attributes.get(n) ?? null,
      setAttribute: (n: string, v: string) => void attributes.set(n, v),
      removeAttribute: (n: string) => void attributes.delete(n),
    },
    querySelector: (selector: string) => {
      const meta = metas.get(selector);
      return meta
        ? { setAttribute: (n: string, v: string) => void meta.set(n, v) }
        : null;
    },
  };
}

it("applies a choice to the page and clears it for Automatic", () => {
  const doc = fakeDocument();
  applyTheme("dark", doc);
  expect(doc.attributes.get("data-theme")).toBe("dark");
  applyTheme("auto", doc);
  expect(doc.attributes.has("data-theme")).toBe(false);
});

it("stores a choice and forgets Automatic", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  Object.assign(globalThis, { document: fakeDocument() });
  saveTheme("light", storage);
  expect(storedTheme(storage)).toBe("light");
  saveTheme("auto", storage);
  expect(storedTheme(storage)).toBe("auto");
  expect(data.size).toBe(0);
  Reflect.deleteProperty(globalThis, "document");
});
