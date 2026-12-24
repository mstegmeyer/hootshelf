import type { Translation } from "../types.ts";

export default {
  title: "Einstellungen",
  groups: {
    you: "Du",
    household: "Haushalt",
  },
  pages: {
    account: {
      title: "Konto",
      description: "Name und Passwort",
    },
    apps: {
      title: "Apps & E-Reader",
      description: "Handy-App, KOReader, OPDS",
    },
    importExport: {
      title: "Import & Export",
      description: "Leseverlauf, CSV-Dateien",
    },
    users: {
      title: "Benutzer",
      description: "Wer sich anmelden kann",
    },
    genres: {
      title: "Genres",
      description: "Hinzufügen, umbenennen oder löschen",
    },
    catalogues: {
      title: "Buchkataloge",
      description: "Woher die Angaben zu Büchern kommen",
    },
    importEbooks: {
      title: "E-Books importieren",
      description: "Aus dem Importordner des Servers",
    },
  },
} satisfies Translation<"settings">;
