import { type Language, languages, resources } from "@hootshelf/locales";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

const isLanguage = (code: string | null): code is Language =>
  code !== null && Object.hasOwn(languages, code);

// The first of the phone's preferred languages the app has, as iOS itself
// picks the language of the app's system texts.
const language =
  getLocales()
    .map((locale) => locale.languageCode)
    .find(isLanguage) ?? "en";

i18n.use(initReactI18next).init({
  resources,
  lng: language,
  fallbackLng: "en",
  defaultNS: "common",
  interpolation: { escapeValue: false },
});

export default i18n;
