import { readdirSync } from "node:fs";
import { commonLanguages } from "@hootshelf/core";
import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { type Language, languages, resources } from "./index.ts";
import { resources as webResources } from "./web.ts";

const languageCodes = Object.keys(languages) as Language[];
const mobileOnlyNamespaces = [
  "connect",
  "downloads",
  "phone-people",
  "scan",
  "server",
  "share",
  "shelf-check",
  "shortcuts",
  "sync",
  "widget",
  "you",
] as const;

type TranslationTree = { [key: string]: string | TranslationTree };

const placeholderPattern = /\{\{\s*([^}]+?)\s*\}\}/g;

const namespacesOnDisk = (language: Language) =>
  readdirSync(new URL(`./${language}/`, import.meta.url))
    .filter((file) => file.endsWith(".ts"))
    .map((file) => file.slice(0, -".ts".length))
    .sort();

const flattenStrings = (
  tree: TranslationTree,
  prefix = "",
): Map<string, string> => {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      entries.set(path, value);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [nestedKey, nestedValue] of flattenStrings(value, path)) {
        entries.set(nestedKey, nestedValue);
      }
    } else {
      throw new Error(`Unexpected translation value at ${path}`);
    }
  }
  return entries;
};

const extractPlaceholders = (text: string): string[] =>
  [
    ...new Set(
      [...text.matchAll(placeholderPattern)].flatMap((m) =>
        m[1] ? [m[1]] : [],
      ),
    ),
  ].sort();

const findEmptyTranslations = (tree: TranslationTree): string[] => {
  const empty: string[] = [];
  for (const [key, value] of flattenStrings(tree)) {
    if (value.trim().length === 0) {
      empty.push(key);
    }
  }
  return empty;
};

const findPlaceholderMismatches = (
  source: TranslationTree,
  target: TranslationTree,
): string[] => {
  const sourceEntries = flattenStrings(source);
  const targetEntries = flattenStrings(target);
  const mismatches: string[] = [];

  for (const [key, sourceText] of sourceEntries) {
    const targetText = targetEntries.get(key);
    if (targetText === undefined) {
      mismatches.push(`${key}: missing translation`);
      continue;
    }
    const expected = extractPlaceholders(sourceText);
    const actual = extractPlaceholders(targetText);
    if (
      expected.length !== actual.length ||
      expected.some((name, index) => name !== actual[index])
    ) {
      mismatches.push(
        `${key}: expected {{${expected.join("}}, {{")}}} but found {{${actual.join("}}, {{")}}}`,
      );
    }
  }

  for (const key of targetEntries.keys()) {
    if (!sourceEntries.has(key)) {
      mismatches.push(`${key}: unexpected extra key`);
    }
  }

  return mismatches;
};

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

describe("web entrypoint", () => {
  it("indexes exactly the declared languages", () => {
    expect(Object.keys(webResources).sort()).toEqual([...languageCodes].sort());
  });

  it("has the same namespaces in every language", () => {
    const [source, ...others] = languageCodes.map((language) =>
      Object.keys(webResources[language]).sort(),
    );
    for (const namespaces of others) {
      expect(namespaces).toEqual(source);
    }
  });

  it.each(languageCodes)(
    "excludes mobile-only namespaces in %s",
    (language) => {
      const webNamespaces = Object.keys(webResources[language]);
      for (const ns of mobileOnlyNamespaces) {
        expect(webNamespaces).not.toContain(ns);
      }
      expect([...webNamespaces, ...mobileOnlyNamespaces].sort()).toEqual(
        Object.keys(resources[language]).sort(),
      );
      for (const ns of webNamespaces) {
        expect(
          webResources[language][ns as keyof (typeof webResources)[Language]],
        ).toBe(resources[language][ns as keyof (typeof resources)[Language]]);
      }
    },
  );
});

describe("translation integrity", () => {
  it.each(languageCodes)(
    "has no empty translation strings in %s",
    (language) => {
      expect(
        findEmptyTranslations(resources[language] as TranslationTree),
      ).toEqual([]);
    },
  );

  it.each(languageCodes.filter((language) => language !== "en"))(
    "matches en keys and {{placeholder}} sets in %s",
    (language) => {
      expect(
        findPlaceholderMismatches(
          resources.en as TranslationTree,
          resources[language] as TranslationTree,
        ),
      ).toEqual([]);
    },
  );

  it.each(languageCodes)(
    "names every common book language in %s",
    (language) => {
      const names = resources[language].books.languages as Record<
        string,
        string
      >;
      for (const code of commonLanguages) {
        expect(
          names[code]?.trim().length,
          `${language}: ${code}`,
        ).toBeGreaterThan(0);
      }
    },
  );

  it.each(languageCodes)(
    "counts a million, for which some languages have a form of their own, in %s",
    async (lng) => {
      const i18n = i18next.createInstance();
      await i18n.init({ lng, fallbackLng: "en", resources });
      expect(i18n.t("library:books", { count: 1_000_000 })).toBe(
        resources[lng].library.books_other.replace("{{count}}", "1000000"),
      );
    },
  );

  it.each(languageCodes)(
    "opens the privacy policy in German or English in %s",
    (language) => {
      expect(resources[language].you.privacyPolicy.url).toBe(
        language === "de"
          ? "https://hootshelf.com/de/datenschutz/"
          : "https://hootshelf.com/privacy/",
      );
    },
  );

  it.each(["fr", "es"] as const)(
    "keeps spaced punctuation on the line of its word in %s",
    (language) => {
      const breaking = [
        ...flattenStrings(resources[language] as TranslationTree),
      ]
        .filter(([, text]) => / [?!:;%»]|« /.test(text))
        .map(([key]) => key);
      expect(breaking).toEqual([]);
    },
  );

  it.each(["es", "it"] as const)("quotes with “…” alone in %s", (language) => {
    const others = [...flattenStrings(resources[language] as TranslationTree)]
      .filter(([, text]) => /[«»]/.test(text))
      .map(([key]) => key);
    expect(others).toEqual([]);
  });

  it("catches empty and whitespace-only translation strings", () => {
    expect(
      findEmptyTranslations({
        ok: "Hello",
        empty: "",
        nested: { blank: "   \t\n ", count_one: "1 book", count_other: "" },
      }),
    ).toEqual(["empty", "nested.blank", "nested.count_other"]);
  });

  it("catches mismatched {{placeholder}} sets and missing plural/nested keys", () => {
    const source: TranslationTree = {
      greeting: "Hello {{name}}, {{count}} items",
      nested: {
        books_one: "{{count}} book in {{year}}",
        books_other: "{{count}} books in {{year}}",
      },
    };
    const broken: TranslationTree = {
      greeting: "Hallo {{name}}, {{cont}} Einträge",
      nested: {
        books_one: "{{year}}: {{count}} Buch",
        books_other: "{{count}} Bücher",
      },
    };
    expect(findPlaceholderMismatches(source, broken)).toEqual([
      "greeting: expected {{count}}, {{name}} but found {{cont}}, {{name}}",
      "nested.books_other: expected {{count}}, {{year}} but found {{count}}",
    ]);
  });
});

it.each([
  ["en", /\blocations?\b/i],
  ["es", /ubicaci/i],
  ["nl", /locatie/i],
] as const)("says place, not location, in %s", (language, word) => {
  const found: string[] = [];
  const walk = (tree: TranslationTree, path: string) => {
    for (const [key, value] of Object.entries(tree)) {
      if (typeof value !== "string") walk(value, `${path}.${key}`);
      // A placeholder's name is not read by anyone.
      else if (word.test(value.replace(/\{\{.*?\}\}/g, ""))) {
        found.push(`${path}.${key}`);
      }
    }
  };
  walk(resources[language] as TranslationTree, language);
  expect(found).toEqual([]);
});

it.each(Object.keys(resources) as (keyof typeof resources)[])(
  "%s asks about several books in the plural",
  (language) => {
    const { whose } = resources[language].add;
    expect(whose.is_other).not.toBe(whose.is_one);
    expect(whose.where_other).not.toBe(whose.where_one);
  },
);

it("names no page of the web app that is gone", () => {
  const gone = /(Statistics|Loans|Household) page/;
  for (const [namespace, texts] of Object.entries(webResources.en)) {
    for (const [key, text] of flattenStrings(texts as TranslationTree)) {
      expect(text, `${namespace}:${key}`).not.toMatch(gone);
    }
  }
});
