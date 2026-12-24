import { resources } from "@hootshelf/locales/web";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { languageFor } from "./language";

export { isLanguage, type Language, languages } from "@hootshelf/locales/web";

i18n.use(initReactI18next).init({
  resources,
  lng: languageFor(null),
  fallbackLng: "en",
  defaultNS: "common",
  interpolation: { escapeValue: false },
});

const syncDocumentLanguage = (language: string) => {
  document.documentElement.lang = language;
};
syncDocumentLanguage(i18n.resolvedLanguage ?? "en");
i18n.on("languageChanged", syncDocumentLanguage);

/** Switches to the language of an account, or of the browser for null. */
export async function showLanguage(account: string | null) {
  const language = languageFor(account);
  if (language !== i18n.resolvedLanguage) await i18n.changeLanguage(language);
}

export default i18n;
