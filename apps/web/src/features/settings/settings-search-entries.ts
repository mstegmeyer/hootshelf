import type { TFunction } from "i18next";
import { type SettingsEntry, searchIndex } from "./settings-search";

/** The index in the words of one language, without what a member cannot open. */
export function settingsEntries(
  t: TFunction,
  isAdmin: boolean,
): SettingsEntry[] {
  // The keys are checked by the test, which translates each in all languages.
  const word = t as unknown as (key: string) => string;
  return searchIndex
    .filter((entry) => isAdmin || !("adminOnly" in entry))
    .map(({ tab, anchor, label }) => ({
      tab,
      anchor,
      label: word(label),
      words: word(`settings:search.words.${anchor}`).split(", "),
    }));
}
