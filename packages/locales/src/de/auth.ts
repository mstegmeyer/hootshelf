import type { Translation } from "../types.ts";

export default {
  setup: {
    title: "Bibliothek einrichten",
    intro:
      "Lege das Administratorkonto an. Weitere Haushaltsmitglieder kannst du danach hinzufügen.",
    submit: "Konto anlegen",
    firstBook: "Willkommen, {{name}}. Was ist dein erstes Buch?",
    later: "Später",
    openLibrary: "Zur Bibliothek",
  },
  login: {
    title: "Anmelden",
    intro: "Melde dich bei eurer Haushaltsbibliothek an.",
    submit: "Anmelden",
    invalid: "E-Mail-Adresse oder Passwort ist falsch.",
    forgot:
      "Passwort vergessen? Die Person, die diese Bibliothek verwaltet, kann es zurücksetzen.",
  },
} satisfies Translation<"auth">;
