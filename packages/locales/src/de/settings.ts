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
      description: "Name, Sprache und Passwort",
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
    sharing: {
      title: "Teilen",
      description: "Links zu Wunschlisten",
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
  sharing: {
    subtitle: "Was Personen ohne Konto öffnen können",
    demoNotice:
      "In der Demo können die Einstellungen zum Teilen nicht geändert werden.",
    wishlists: "Links zu Wunschlisten",
    wishlistsLabel: "Personen ohne Konto dürfen Wunschlisten öffnen",
    wishlistsNote:
      "Alle im Haushalt können dann einen Link zu ihrer Wunschliste verschicken. Dafür muss der Server von außerhalb eures Zuhauses erreichbar sein.",
    wishlistsOff:
      "Solange das ausgeschaltet ist, funktionieren bereits verschickte Links nicht, und „Wunschliste teilen“ bietet die Liste als Text an. Nach dem Einschalten funktionieren dieselben Links wieder. Im Haushalt sind Wunschlisten immer sichtbar.",
  },
} satisfies Translation<"settings">;
