import type { Translation } from "../types.ts";

export default {
  title: "Kataloge",
  subtitle:
    "Welche Buchkataloge gefragt werden, in welcher Reihenfolge und ob sie erreichbar sind",
  menu: "Kataloge",
  demoNotice:
    "In der Demo können die Katalogeinstellungen nicht geändert werden.",
  test: "Kataloge testen",
  testing: "Teste…",
  testedIsbn: "Getestet mit ISBN {{isbn}}",
  orderTitle: "Buchkataloge",
  orderIntro:
    "Ziehen zum Sortieren. Abfragen fragen die aktiven Kataloge in dieser Reihenfolge und füllen Lücken aus den nächsten.",
  moveUp: "{{name}} nach oben",
  moveDown: "{{name}} nach unten",
  toggleCatalogue: "{{name}} verwenden",
  names: {
    openlibrary: "Open Library",
    googlebooks: "Google Books",
    dnb: "Deutsche Nationalbibliothek (DNB)",
    dnb_covers: "DNB-Cover",
  },
  descriptions: {
    openlibrary: "Internationaler Buchkatalog und Cover",
    googlebooks:
      "Breite Abdeckung englischsprachiger und internationaler Bücher",
    dnb: "Katalog der Deutschen Nationalbibliothek",
  },
  status: {
    on: "An",
    off: "Aus",
    needs_key: "Schlüssel nötig",
  },
  googleNeedsKeyNote:
    "Google Books wird übersprungen, bis ein API-Schlüssel hinterlegt ist.",
  googleKeyLink: "So bekommst du einen Google-Books-API-Schlüssel",
  dnbFirstLabel: "Deutsche ISBNs: DNB zuerst",
  dnbFirstHint:
    "Fragt bei ISBNs ab 978-3 zuerst die Deutsche Nationalbibliothek.",
  keyTitle: "Google-Books-API-Schlüssel",
  keyIntro:
    "Google verlangt für jede Abfrage einen API-Schlüssel. Einmal gespeichert, wird der Schlüssel nie wieder an Browser gesendet.",
  keyFromEnv:
    "Über die Umgebung gesetzt (GOOGLE_BOOKS_API_KEY, endet auf …{{lastFour}}).",
  keyFromEnvShort: "Über die Umgebung gesetzt (GOOGLE_BOOKS_API_KEY).",
  keyFromDb: "In der Datenbank gespeichert (endet auf …{{lastFour}}).",
  keyFromDbShort: "In der Datenbank gespeichert.",
  keyNone: "Kein API-Schlüssel hinterlegt.",
  keyLabel: "API-Schlüssel",
  keyPlaceholder: "AIza…",
  keySave: "Schlüssel speichern",
  keyReplace: "Schlüssel ersetzen",
  keyRemove: "Schlüssel entfernen",
  keySaved: "Google-Books-API-Schlüssel gespeichert.",
  keyRemoved: "Google-Books-API-Schlüssel entfernt.",
  keyBackupNote:
    "Ein hier gespeicherter Schlüssel liegt in library.db und ist in Datenbanksicherungen enthalten.",
  dnbCoversTitle: "DNB-Cover",
  dnbCoversToggle: "DNB-Cover verwenden",
  dnbCoversFromEnv: "Über die Umgebung gesetzt (DNB_COVERS_URL).",
  dnbCoversLicence:
    "Die DNB zeigt diese Cover über den Cover-Dienst des VLB im Rahmen einer Vereinbarung für Bibliotheken und verweist für jede Weiterverwendung an das VLB. Ob deine Nutzung abgedeckt ist, entscheidest du selbst.",
  dnbCoversLicenceLink: "Hinweis der DNB zu Katalogbildern",
  testResult: {
    ok: "OK · {{ms}} ms",
    disabled: "Aus",
    no_key: "Kein API-Schlüssel",
    rate_limited: "Kontingent aufgebraucht (HTTP 429)",
    timeout: "Zeitüberschreitung",
    errorHttp: "Fehlgeschlagen (HTTP {{status}})",
    error: "Nicht erreichbar",
  },
} satisfies Translation<"catalogues">;
