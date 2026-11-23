import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Language, languages, resources } from "./index.ts";

const languageCodes = Object.keys(languages) as Language[];

const namespacesOnDisk = (language: Language) =>
  readdirSync(new URL(`./${language}/`, import.meta.url))
    .filter((file) => file.endsWith(".ts"))
    .map((file) => file.slice(0, -".ts".length))
    .sort();

describe("locales index", () => {
  it.each(languageCodes)("exports every file in the %s folder", (language) => {
    expect(Object.keys(resources[language]).sort()).toEqual(
      namespacesOnDisk(language),
    );
  });

  it("indexes exactly the declared languages", () => {
    expect(Object.keys(resources).sort()).toEqual([...languageCodes].sort());
  });

  it("has the same namespaces in every language", () => {
    const [source, ...others] = languageCodes.map((language) =>
      Object.keys(resources[language]).sort(),
    );
    for (const namespaces of others) {
      expect(namespaces).toEqual(source);
    }
  });
});
