import { isLanguage, type Language } from "@hootshelf/locales/web";

/** Older versions remembered every browser's language here; nothing writes it now. */
const rememberedKey = "language";

/** Leaves with the demo visitor, see `clearUserStorage`. */
export const demoLanguageKey = "demo.language";

const known = (code: string | null | undefined): Language | null => {
  const language = code?.split("-")[0] ?? null;
  return isLanguage(language) ? language : null;
};

type Reader = Pick<Storage, "getItem">;

function read(storage: Reader, key: string) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** The language somebody picked, or null when it is the browser's to say. */
export function chosenLanguage(
  account: string | null,
  storage: Reader = localStorage,
): Language | null {
  const demo = read(storage, demoLanguageKey);
  if (demo !== null) return known(demo);
  return known(account) ?? known(read(storage, rememberedKey));
}

/** The language to show for an account's, null being none or nobody signed in. */
export function languageFor(
  account: string | null,
  storage: Reader = localStorage,
  preferred: readonly string[] = navigator.languages,
): Language {
  return (
    chosenLanguage(account, storage) ??
    preferred.map(known).find((language) => language !== null) ??
    "en"
  );
}

export const forgetRememberedLanguage = (
  storage: Pick<Storage, "removeItem"> = localStorage,
) => storage.removeItem(rememberedKey);

/** Visitors share the demo's accounts, so their choice stays in the browser. */
export const keepDemoLanguage = (
  language: Language | null,
  storage: Pick<Storage, "setItem"> = localStorage,
) => storage.setItem(demoLanguageKey, language ?? "auto");
