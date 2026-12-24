import { readFileSync } from "node:fs";
import { languages } from "@hootshelf/locales";
import { describe, expect, it } from "vitest";
import config from "../../app.config.ts";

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
  const translated = Object.keys(languages).filter((code) => code !== "en");

  it("are set for every language of the app", () => {
    expect(config.locales).toEqual(
      Object.fromEntries(
        Object.keys(languages).map((code) => [code, `./locales/${code}.json`]),
      ),
    );
  });

  it.each(Object.keys(languages))("are for iOS only in %s", (language) => {
    // Top-level entries also become Android strings, and Android's release
    // lint refuses a translated string that has no default.
    expect(Object.keys(file(language))).toEqual(["ios"]);
  });

  it("name only Info.plist usage descriptions", () => {
    for (const key of Object.keys(en)) {
      expect(key).toMatch(/^NS\w+UsageDescription$/);
    }
  });

  it.each(translated)("translate every text into %s", (language) => {
    const texts = read(language);
    expect(Object.keys(texts).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en)) {
      expect(texts[key]).toBeTruthy();
      expect(texts[key]).not.toBe(en[key]);
    }
  });
});
