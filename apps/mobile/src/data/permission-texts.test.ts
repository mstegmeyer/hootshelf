import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const file = (language: string): Record<string, unknown> =>
  JSON.parse(
    readFileSync(
      new URL(`../../locales/${language}.json`, import.meta.url),
      "utf8",
    ),
  );

const read = (language: string) => file(language).ios as Record<string, string>;

describe("iOS permission texts (locales/)", () => {
  const en = read("en");
  const de = read("de");

  it("are for iOS only", () => {
    // Top-level entries also become Android strings, and Android's release
    // lint refuses a German string that has no default.
    expect(Object.keys(file("en"))).toEqual(["ios"]);
    expect(Object.keys(file("de"))).toEqual(["ios"]);
  });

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
