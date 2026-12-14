import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (language: string): Record<string, string> =>
  JSON.parse(
    readFileSync(
      new URL(`../../locales/${language}.json`, import.meta.url),
      "utf8",
    ),
  );

describe("iOS permission texts (locales/)", () => {
  const en = read("en");
  const de = read("de");

  it("name only Info.plist usage descriptions", () => {
    for (const key of Object.keys(en)) {
      expect(key).toMatch(/^NS\w+UsageDescription$/);
    }
  });

  it("have the same keys in English and German", () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
  });

  it("translate every text", () => {
    for (const key of Object.keys(en)) {
      expect(de[key]).toBeTruthy();
      expect(de[key]).not.toBe(en[key]);
    }
  });
});
