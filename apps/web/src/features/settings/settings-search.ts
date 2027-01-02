import { fold } from "@hootshelf/core";
import type { SettingsTab } from "./pages.ts";

/**
 * What can be found: the `id` on the page, its name there and other words for
 * it. The texts are keys of the locales.
 */
export const searchIndex = [
  { tab: "you", anchor: "name", label: "common:form.name" },
  { tab: "you", anchor: "language", label: "account:languageTitle" },
  { tab: "you", anchor: "appearance", label: "common:account.appearance" },
  { tab: "you", anchor: "password", label: "account:passwordTitle" },
  {
    tab: "listening",
    anchor: "skip-back",
    label: "audiobooks:listening.skipBack",
  },
  {
    tab: "listening",
    anchor: "skip-forward",
    label: "audiobooks:listening.skipForward",
  },
  { tab: "listening", anchor: "speed", label: "audiobooks:player.speed" },
  { tab: "listening", anchor: "rewind", label: "audiobooks:listening.rewind" },
  { tab: "devices", anchor: "phone-app", label: "account:phoneTitle" },
  { tab: "devices", anchor: "e-readers", label: "account:opdsTitle" },
  { tab: "devices", anchor: "assistants", label: "account:assistantsTitle" },
  {
    tab: "household",
    anchor: "who-signs-in",
    label: "users:signIn.title",
    adminOnly: true,
  },
  {
    tab: "household",
    anchor: "wishlist-links",
    label: "users:wishlistLinks.title",
    adminOnly: true,
  },
  {
    tab: "household",
    anchor: "new-language",
    label: "users:defaultLanguage.title",
    adminOnly: true,
  },
  { tab: "genres", anchor: "genres", label: "settings:pages.genres.title" },
  {
    tab: "catalogues",
    anchor: "catalogue-order",
    label: "catalogues:orderTitle",
    adminOnly: true,
  },
  {
    tab: "catalogues",
    anchor: "google-books-key",
    label: "catalogues:keyTitle",
    adminOnly: true,
  },
  {
    tab: "catalogues",
    anchor: "dnb-covers",
    label: "catalogues:dnbCoversTitle",
    adminOnly: true,
  },
  {
    tab: "files",
    anchor: "import-folders",
    label: "settings:files.folders",
    adminOnly: true,
  },
  { tab: "files", anchor: "reading-history", label: "settings:files.history" },
  {
    tab: "files",
    anchor: "file-names",
    label: "settings:files.names",
    adminOnly: true,
  },
  { tab: "files", anchor: "take-out", label: "settings:files.takeOut" },
  { tab: "about", anchor: "support", label: "settings:about.support" },
  {
    tab: "about",
    anchor: "open-source",
    label: "settings:pages.openSource.title",
  },
  { tab: "about", anchor: "help", label: "settings:about.help" },
] as const satisfies {
  tab: SettingsTab;
  anchor: string;
  label: string;
  adminOnly?: true;
}[];

export type SettingsEntry = {
  tab: SettingsTab;
  anchor: string;
  label: string;
  words: string[];
};

/** The settings whose name holds the text, then those with it in another word. */
export function findSettings(
  entries: readonly SettingsEntry[],
  q: string,
): SettingsEntry[] {
  const text = fold(q.trim());
  if (!text) return [];
  const has = (word: string) => fold(word).includes(text);
  const byLabel = entries.filter(({ label }) => has(label));
  return [
    ...byLabel,
    ...entries.filter(
      (entry) => !byLabel.includes(entry) && entry.words.some(has),
    ),
  ];
}
