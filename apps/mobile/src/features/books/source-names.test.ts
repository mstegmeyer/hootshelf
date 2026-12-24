import { type Language, resources } from "@hootshelf/locales";
import { createInstance } from "i18next";
import { expect, test } from "vitest";
import { sourceNames } from "./source-names.ts";

async function namesIn(language: Language, sources: string[]) {
  const i18n = createInstance();
  await i18n.init({ resources, lng: language });
  return sourceNames(i18n.getFixedT(language, "books"), sources);
}

test("names the catalogues a book's data is from", async () => {
  expect(await namesIn("en", ["bnf", "openlibrary"])).toEqual([
    "Bibliothèque nationale de France",
    "Open Library",
  ]);
});

test("names catalogues of a newer server once, without their keys", async () => {
  const sources = ["openlibrary", "newer", "newest"];
  expect(await namesIn("en", sources)).toEqual([
    "Open Library",
    "another catalogue",
  ]);
  expect(await namesIn("de", sources)).toEqual([
    "Open Library",
    "einem anderen Katalog",
  ]);
});
