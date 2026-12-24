import { beforeEach, expect, it } from "vitest";
import {
  chosenLanguage,
  forgetRememberedLanguage,
  keepDemoLanguage,
  languageFor,
} from "./language";

const entries = new Map<string, string>();
const storage = {
  getItem: (key: string) => entries.get(key) ?? null,
  setItem: (key: string, value: string) => void entries.set(key, value),
  removeItem: (key: string) => void entries.delete(key),
};
beforeEach(() => entries.clear());

it("shows the account's language before any the browser asks for", () => {
  expect(languageFor("de", storage, ["fr-FR", "en"])).toBe("de");
  expect(chosenLanguage("de", storage)).toBe("de");
});

it("follows the browser without a choice, in the first language we have", () => {
  expect(chosenLanguage(null, storage)).toBeNull();
  expect(languageFor(null, storage, ["pl", "nl-BE", "de"])).toBe("nl");
  expect(languageFor(null, storage, ["pl"])).toBe("en");
  expect(languageFor("tlh", storage, ["it"])).toBe("it");
});

it("still reads what an older version remembered, until it is forgotten", () => {
  storage.setItem("language", "de-AT");
  expect(languageFor(null, storage, ["en"])).toBe("de");
  expect(chosenLanguage(null, storage)).toBe("de");
  expect(languageFor("fr", storage, ["en"])).toBe("fr");

  forgetRememberedLanguage(storage);
  expect(languageFor(null, storage, ["en"])).toBe("en");
});

it("lets a demo visitor choose without the shared account", () => {
  keepDemoLanguage("es", storage);
  expect(languageFor("fr", storage, ["en"])).toBe("es");
  keepDemoLanguage(null, storage);
  expect(chosenLanguage("fr", storage)).toBeNull();
  expect(languageFor("fr", storage, ["en"])).toBe("en");
});

it("follows the browser when the storage is blocked", () => {
  const blocked = {
    getItem: () => {
      throw new Error("denied");
    },
  };
  expect(languageFor(null, blocked, ["it"])).toBe("it");
});
