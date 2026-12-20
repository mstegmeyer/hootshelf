import { describe, expect, test } from "vitest";
import {
  defaultReaderSettings,
  normalizeTextSize,
  parseReaderSettings,
  readerCss,
} from "./settings";

describe("normalizeTextSize", () => {
  test("clamps and rounds to tenths", () => {
    expect(normalizeTextSize(0.3)).toBe(0.8);
    expect(normalizeTextSize(3.5)).toBe(2);
    expect(normalizeTextSize(1.14)).toBe(1.1);
    expect(normalizeTextSize("bad")).toBe(1);
    expect(normalizeTextSize(Number.NaN)).toBe(1);
  });
});

describe("parseReaderSettings", () => {
  test("returns fallback when missing or invalid", () => {
    expect(parseReaderSettings(null, "dark")).toEqual({
      ...defaultReaderSettings,
      theme: "dark",
    });
    expect(parseReaderSettings("{bad", "sepia")).toEqual({
      ...defaultReaderSettings,
      theme: "sepia",
    });
  });

  test("normalizes valid stored JSON", () => {
    expect(
      parseReaderSettings(
        JSON.stringify({
          textSize: 1.3,
          theme: "sepia",
          typeface: "literata",
        }),
      ),
    ).toEqual({
      textSize: 1.3,
      theme: "sepia",
      typeface: "literata",
    });
  });

  test("falls back per unknown field", () => {
    expect(
      parseReaderSettings(
        JSON.stringify({ textSize: 1.2, theme: "neon", typeface: "comic" }),
      ),
    ).toEqual({
      textSize: 1.2,
      theme: "light",
      typeface: "book",
    });
  });
});

describe("readerCss", () => {
  test("applies theme palette, font size, and typeface", () => {
    const css = readerCss(
      { textSize: 1.2, theme: "sepia", typeface: "literata" },
      "@font-face { font-family: 'Literata Variable'; }",
    );
    expect(css).toContain("--theme-bg-color: #f4ecd8");
    expect(css).toContain("#f4ecd8");
    expect(css).toContain("#5f4b32");
    expect(css).toContain("font-size: 120%");
    expect(css).toContain("Literata Variable");
  });

  test("omits font-family override for book's own typeface", () => {
    const css = readerCss({ textSize: 1, theme: "light", typeface: "book" });
    expect(css).not.toContain("font-family:");
  });
});
