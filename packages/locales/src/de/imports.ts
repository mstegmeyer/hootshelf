import type { Translation } from "../types.ts";

export default {
  title: "E-Books importieren",
  subtitle:
    "EPUBs und PDFs, die in den Importordner auf dem Server kopiert wurden, auch eine Calibre-Bibliothek",
  menu: "E-Books importieren",
  empty:
    "Im Importordner liegen keine E-Books. Kopiere EPUB- oder PDF-Dateien oder eine Calibre-Bibliothek nach _import im Hörbuchordner und sieh dann noch einmal nach.",
  checkAgain: "Noch einmal nachsehen",
  reading: "Der Importordner wird gelesen …",
  actionLabel: "Was mit {{title}} geschehen soll",
  actions: {
    new: "Neues Buch",
    attach: "Zu „{{title}}“",
    skip: "Überspringen",
  },
  series: "Band {{position}} von {{name}}",
  calibre: "Calibre",
  catalogues: "Kataloge",
  fetch: {
    action: "Angaben zu {{title}} aus den Katalogen holen",
    revert: "Zurück zu den Angaben aus {{source}}",
    files: "der Datei",
    notFound: "Kein Katalog kennt diese ISBN",
    unavailable:
      "Die Kataloge sind nicht erreichbar. Versuche es später noch einmal.",
  },
  problems: {
    duplicate_file: "Schon in der Bibliothek",
    format_exists: "Das passende Buch hat schon eine Datei in diesem Format",
    unsupported_file: "Kein lesbares EPUB oder PDF",
    file_too_large: "Zu groß",
    isbn_taken: "Ein anderes Buch hat diese ISBN",
    not_found: "Nicht mehr im Importordner",
    other: "Konnte nicht hinzugefügt werden",
  },
  openBook: "Buch öffnen",
  start_one: "{{count}} Buch importieren",
  start_other: "{{count}} Bücher importieren",
  nothingChosen: "Nichts zum Importieren ausgewählt",
  progress: "{{done}} von {{count}} importiert",
  stop: "Anhalten",
  stopped:
    "Angehalten. Was nicht importiert wurde, liegt weiter im Importordner.",
  done_one: "{{count}} Buch importiert.",
  done_other: "{{count}} Bücher importiert.",
  failed_one:
    "{{count}} konnte nicht importiert werden und bleibt im Importordner:",
  failed_other:
    "{{count}} konnten nicht importiert werden und bleiben im Importordner:",
  toLibrary: "Zur Bibliothek",
} satisfies Translation<"imports">;
