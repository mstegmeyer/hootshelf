import type { Translation } from "../types.ts";

export default {
  title: "E-Books importieren",
  subtitle:
    "EPUBs und PDFs, die in den Importordner auf dem Server kopiert wurden, auch eine Calibre-Bibliothek",
  empty:
    "Im Importordner liegen keine E-Books. Kopiere EPUB- oder PDF-Dateien oder eine Calibre-Bibliothek nach _import im E-Book-Ordner und sieh dann noch einmal nach.",
  inAudiobookFolder:
    "Einige dieser E-Books liegen in _import im Hörbuchordner. Ab Version 2 wird dort nicht mehr nachgesehen: Kopiere E-Books künftig nach _import im E-Book-Ordner.",
  checkAgain: "Noch einmal nachsehen",
  reading: "Der Importordner wird gelesen …",
  actions: {
    attach: "Zu „{{title}}“",
  },
  series: "Band {{position}} von {{name}}",
  calibre: "Calibre",
  catalogues: "Kataloge",
  fetch: {
    action: "Angaben zu {{title}} aus den Katalogen holen",
    revert: "Zurück zu den Angaben aus {{source}}",
    files: "der Datei",
    notFound: "Kein Katalog kennt dieses Buch.",
    unavailable:
      "Die Kataloge sind nicht erreichbar. Versuche es später noch einmal.",
    byIsbn: "Über die ISBN gefunden.",
    otherBook: "Die ISBN der Datei gehört zu „{{title}}“.",
    byTitle: "Über Titel und Autor gefunden.",
    chooseAnother: "Anderes wählen",
    unsure: "Die Kataloge finden das Buch nicht eindeutig.",
    choose: "Buch wählen",
    which: "Welches Buch ist es?",
  },
  problems: {
    edition_unanswered:
      "Für die gewählte Ausgabe haben die Kataloge nicht geantwortet",
    duplicate_file: "Schon in der Bibliothek",
    format_exists: "Das passende Buch hat schon eine Datei in diesem Format",
    unsupported_file: "Kein EPUB oder PDF",
    unreadable_file: "Die Datei konnte nicht gelesen werden",
    file_too_large: "Zu groß",
    isbn_taken: "Ein anderes Buch hat diese ISBN",
    not_found: "Nicht mehr im Importordner",
    other: "Konnte nicht hinzugefügt werden",
  },
  openBook: "Buch öffnen",
  start_one: "{{count}} Buch importieren",
  start_other: "{{count}} Bücher importieren",
  progress: "{{done}} von {{count}} importiert",
  stop: "Anhalten",
  stopped:
    "Angehalten. Was nicht importiert wurde, liegt weiter im Importordner.",
  groups: {
    ready_one: "{{formatted}} bereit.",
    ready_other: "{{formatted}} bereit.",
    decision_one: "{{formatted}} braucht eine Entscheidung.",
    decision_other: "{{formatted}} brauchen eine Entscheidung.",
    problem_one: "{{formatted}} lässt sich nicht lesen.",
    problem_other: "{{formatted}} lassen sich nicht lesen.",
    here_one: "{{formatted}} ist schon in der Bibliothek.",
    here_other: "{{formatted}} sind schon in der Bibliothek.",
  },
  nothingToDo: "Nichts zu tun.",
  yourTurn: "Du bist dran.",
  showList: "Liste zeigen",
  hideList: "Liste ausblenden",
  leaveOut: "Weglassen",
  putBack: "Wieder dazunehmen",
  leftOut: "Weggelassen",
  itsNew: "Es ist ein neues Buch",
  addTo: "Zum Buch in {{place}} hinzufügen",
  addToIt: "Zu deinem Buch hinzufügen",
  lookFor: "Selbst suchen",
  oneMore: "Eins mehr ist bereit",
  couldBe: "{{title}} könnte eines davon sein:",
  hereAlready: "{{title}}: Das Buch hat schon eine Datei in diesem Format.",
  replaceFile: "Datei auf der Seite von {{title}} ersetzen",
  lookAtThem: "Ansehen",
  backToRest: "Zurück zum Rest",
  importMore_one: "Noch {{count}} importieren",
  importMore_other: "Noch {{count}} importieren",
  arrived_one: "{{formatted}} neues Buch in deiner Bibliothek",
  arrived_other: "{{formatted}} neue Bücher in deiner Bibliothek",
  failed_one:
    "{{count}} ließ sich nicht importieren und bleibt im Importordner.",
  failed_other:
    "{{count}} ließen sich nicht importieren und bleiben im Importordner.",
  audiobooks: {
    title: "Hörbücher importieren",
    subtitle:
      "Hörbücher, die in den Importordner auf dem Server kopiert wurden.",
    guide: "Kommst du von Audible?",
    empty:
      "Im Importordner liegen keine Hörbücher. Kopiere sie nach _import im Hörbuchordner, warte, bis alles kopiert ist, und sieh dann noch einmal nach.",
    missing: "Es fehlt: {{gaps}}.",
    gaps: {
      authors: "Autor",
      description: "Beschreibung",
      genre: "Genre",
      publishedYear: "Jahr",
      cover: "Cover",
    },
    problems: {
      unreadable_file:
        "Eine Datei konnte nicht gelesen werden. Wird sie noch kopiert?",
      format_exists: "Das passende Buch hat schon ein Hörbuch",
      mixed_folder:
        "Dateien mehrerer Hörbücher. Lege für jedes Buch einen eigenen Ordner an.",
      crowded_folder:
        "In diesem Ordner liegen noch andere Bücher. Verschiebe sie zuerst.",
      changed:
        "Die Dateien haben sich inzwischen geändert. Warte, bis alles kopiert ist, und sieh dann noch einmal nach.",
    },
  },
  readingHistory: {
    title: "Leseverlauf importieren",
    subtitle: "Aus Goodreads oder StoryGraph",
    uploadTitle: "CSV-Export auswählen",
    uploadHint:
      "Lade eine aus Goodreads oder StoryGraph exportierte CSV-Datei hoch. Erst nach deiner Bestätigung in der Vorschau wird etwas gespeichert.",
    chooseFile: "CSV-Datei wählen",
    parsing: "CSV wird gelesen und mit der Bibliothek abgeglichen …",
    unsupportedFormat:
      "Diese Datei ist kein erkannter Goodreads- oder StoryGraph-CSV-Export.",
    emptyCsv: "Diese CSV-Datei enthält keine Bücher zum Importieren.",
    source: {
      goodreads: "Goodreads-Export",
      storygraph: "StoryGraph-Export",
    },
    filters: {
      all: "Alle ({{count}})",
      matched: "Zugeordnet ({{count}})",
      lookedUp: "Nachgeschlagen ({{count}})",
      notFound: "Nicht gefunden ({{count}})",
      alreadyImported: "Schon importiert ({{count}})",
    },
    lookup: {
      pending_one: "{{count}} Buch noch nicht in den Katalogen gesucht.",
      pending_other: "{{count}} Bücher noch nicht in den Katalogen gesucht.",
      running:
        "Angaben werden in den Katalogen gesucht ({{done}} von {{total}}) …",
      start: "In Katalogen suchen",
      resume: "Suche fortsetzen",
      stop: "Suche anhalten",
      unavailable:
        "Die Kataloge konnten nicht erreicht werden. Du kannst später fortsetzen oder mit den Angaben aus der CSV importieren.",
    },
    badges: {
      matchedIsbn: "In der Bibliothek (ISBN)",
      matchedTitle: "In der Bibliothek (Titel & Autor)",
      lookedUp: "In Katalogen gefunden",
      notFound: "Nicht in Katalogen gefunden",
      pending: "Noch nicht geprüft",
      alreadyImported: "Schon in deinem Leseverlauf",
    },
    statuses: {
      read: "Gelesen",
      reading: "Am Lesen",
      want: "Möchte ich lesen",
      abandoned: "Abgebrochen",
    },
    notices: {
      skipped_one:
        "{{count}} Zeile in der Datei hat keinen Titel und wurde ausgelassen.",
      skipped_other:
        "{{count}} Zeilen in der Datei haben keinen Titel und wurden ausgelassen.",
      repeated_one: "{{count}} Buch kommt mehrfach in der Datei vor.",
      repeated_other: "{{count}} Bücher kommen mehrfach in der Datei vor.",
      unreadable_one:
        "{{count}} Eintrag hat ein Datum, eine Seitenzahl oder eine Bewertung, die nicht gelesen werden konnte.",
      unreadable_other:
        "{{count}} Einträge haben ein Datum, eine Seitenzahl oder eine Bewertung, die nicht gelesen werden konnte.",
    },
    hints: {
      repeated: "Dasselbe Buch wie in Zeile {{line}} der Datei",
      dates: "Datum nicht lesbar",
      pages: "Seitenzahl nicht lesbar",
      rating: "Bewertung nicht lesbar",
    },
    columns: {
      book: "Buch",
      match: "Zuordnung",
      action: "Aktion",
    },
    actions: {
      match: "Zu „{{title}}“",
      create: "Buch anlegen (nicht im Besitz)",
      skip: "Überspringen",
    },
    actionLabel: "Was mit {{title}} geschehen soll",
    start_one: "{{count}} Eintrag importieren",
    start_other: "{{count}} Einträge importieren",
    nothingChosen: "Nichts zum Importieren ausgewählt",
    discard: "Neu beginnen",
    doneSummary:
      "{{readings}} Leseeinträge importiert ({{books}} neue Bücher angelegt, {{skipped}} übersprungen).",
    toReading: "Zu Lesen",
    toStatistics: "Zu Statistiken",
  },
} satisfies Translation<"imports">;
