import type { Translation } from "../types.ts";

export default {
  title: "Einstellungen",
  groups: {
    you: "Du",
    household: "Haushalt",
    about: "Über Hootshelf",
  },
  pages: {
    account: {
      title: "Konto",
      description: "Name, Sprache und Passwort",
    },
    apps: {
      title: "Apps & E-Reader",
      description: "Handy-App, KOReader, OPDS, Assistenten",
    },
    listening: {
      title: "Hören",
      description: "Tempo, Sprungtasten und Pausen",
    },
    importExport: {
      title: "Import & Export",
      description: "Leseverlauf, CSV-Dateien",
    },
    users: {
      title: "Benutzer",
      description: "Wer sich anmelden kann, Links zu Wunschlisten",
    },
    genres: {
      title: "Genres",
      description: "Hinzufügen, umbenennen oder löschen",
    },
    catalogues: {
      title: "Buchkataloge",
      description: "Woher die Angaben zu Büchern kommen",
    },
    files: {
      title: "Dateien & Ordner",
      description: "Namen der gespeicherten Bücher",
    },
    openSource: {
      title: "Open-Source-Software",
      description: "Woraus Hootshelf besteht",
    },
  },
} satisfies Translation<"settings">;
