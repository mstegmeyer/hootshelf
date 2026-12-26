/** The languages the book form offers by name, as BCP 47 codes. */
export const commonLanguages = [
  "en",
  "de",
  "fr",
  "es",
  "it",
  "nl",
  "pt",
  "sv",
  "da",
  "no",
  "fi",
  "pl",
  "cs",
  "hu",
  "ru",
  "uk",
  "el",
  "tr",
  "ar",
  "he",
  "ja",
  "zh",
  "ko",
  "la",
] as const;

export type CommonLanguage = (typeof commonLanguages)[number];

export type LanguageOption = { code: string; label: string };

/**
 * The common languages plus `others`, such as those the library's books have,
 * each named by `nameOf` and sorted by that name in `locale`.
 */
export function languageOptions(
  others: readonly string[],
  nameOf: (code: string) => string | undefined,
  locale: string | undefined,
): LanguageOption[] {
  const codes = new Set<string>([...commonLanguages, ...others]);
  const collator = new Intl.Collator(locale);
  return [...codes]
    .map((code) => ({ code, label: nameOf(code) ?? code }))
    .sort((a, b) => collator.compare(a.label, b.label));
}
