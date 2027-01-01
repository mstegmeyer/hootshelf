import { resources } from "@hootshelf/locales/web";
import i18next from "i18next";
import { describe, expect, test } from "vitest";
import { findSettings, searchIndex } from "./settings-search";
import { settingsEntries } from "./settings-search-entries";

async function entries(lng: string) {
  const i18n = i18next.createInstance();
  await i18n.init({ resources, lng, defaultNS: "common" });
  return settingsEntries(i18n.getFixedT(lng), true);
}

const anchors = (found: { anchor: string }[]) =>
  found.map(({ anchor }) => anchor);

const keys = searchIndex.map(({ label }) => label.split(":")[1]);

describe("the search of the settings", () => {
  test("finds the password by the start of the word", async () => {
    const [first] = findSettings(await entries("en"), "passw");
    expect(first).toMatchObject({ tab: "you", anchor: "password" });
  });

  test("finds by another word in German", async () => {
    expect(anchors(findSettings(await entries("de"), "Hörbücher"))).toContain(
      "speed",
    );
  });

  test("opens Catalogues at the key for google", async () => {
    expect(anchors(findSettings(await entries("en"), "google"))[0]).toBe(
      "google-books-key",
    );
  });

  test("gives nothing for an empty text", async () => {
    expect(findSettings(await entries("en"), "  ")).toEqual([]);
  });

  test("has a name and words for every entry in every language", async () => {
    for (const language of Object.keys(resources)) {
      for (const { label, words } of await entries(language)) {
        // A key that is missing comes back as it is, without its namespace.
        expect(keys).not.toContain(label);
        expect(words.join()).not.toContain("search.words");
      }
    }
  });

  test("leaves the admin's settings out for a member", async () => {
    const i18n = i18next.createInstance();
    await i18n.init({ resources, lng: "en", defaultNS: "common" });
    const own = settingsEntries(i18n.getFixedT("en"), false);
    expect(own.map(({ tab }) => tab)).not.toContain("household");
    expect(own.length).toBeLessThan(searchIndex.length);
  });
});
