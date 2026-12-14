import { expect, it } from "vitest";
import { commonLanguages, languageOptions } from "./languages.ts";

const namesIn = (locale: string) => (code: string) =>
  new Intl.DisplayNames(locale, { type: "language" }).of(code);

it("has no duplicate codes in commonLanguages", () => {
  expect(new Set(commonLanguages).size).toBe(commonLanguages.length);
});

it("names the common languages and sorts them by name", () => {
  const options = languageOptions(null, namesIn("en"), "en");
  expect(options).toHaveLength(commonLanguages.length);
  expect(options.slice(0, 3)).toEqual([
    { code: "ar", label: "Arabic" },
    { code: "zh", label: "Chinese" },
    { code: "cs", label: "Czech" },
  ]);
  expect(options.at(-1)).toEqual({ code: "uk", label: "Ukrainian" });
});

it("sorts by the names in the interface language", () => {
  const options = languageOptions(null, namesIn("de"), "de");
  expect(options.map((option) => option.label).slice(0, 4)).toEqual([
    "Arabisch",
    "Chinesisch",
    "Dänisch",
    "Deutsch",
  ]);
});

it("keeps a book's code that is not in the list, under its name", () => {
  const options = languageOptions("gsw", namesIn("en"), "en");
  expect(options).toHaveLength(commonLanguages.length + 1);
  expect(options).toContainEqual({ code: "gsw", label: "Swiss German" });
  expect(languageOptions("en", namesIn("en"), "en")).toHaveLength(
    commonLanguages.length,
  );
});

it("shows a code without a name as it is", () => {
  const options = languageOptions("xx", () => undefined, "en");
  expect(options).toContainEqual({ code: "xx", label: "xx" });
});
