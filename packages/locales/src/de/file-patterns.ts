import type { Translation } from "../types.ts";

export default {
  demoNotice: "In der Demo können die Muster nicht geändert werden.",
  layouts: {
    label: "Aufbau",
    title: "Autor / Titel",
    series: "Autor / Reihe / Titel",
    flat: "Keine Autorenordner",
    own: "Eigene Muster",
  },
  ownHint: "Aus Wörtern wie {author} und {title} zusammengesetzt",
  withoutSeries: "Ohne Reihe: {{path}}",
  fields: {
    ebook: "E-Books",
    audiobook: "Hörbücher in einer Datei",
    tracks: "Hörbücher in mehreren Dateien",
  },
  insertWord: "Wort einfügen",
  wordsOpen:
    "Die Liste der Wörter ist offen. Wähle eines mit der Pfeiltaste nach unten.",
  wordsHint:
    "Hat ein Buch keine Reihe, entfallen {series} und {number - }, samt Bindestrich.",
  preview: "Vorschau",
  hidePreview: "Vorschau ausblenden",
  noSeries: "(ohne Reihe)",
  more: "und {{count}} weitere",
  move: {
    ebooks_one: "{{count}} E-Book",
    ebooks_other: "{{count}} E-Books",
    audiobooks_one: "{{count}} Hörbuch",
    audiobooks_other: "{{count}} Hörbücher",
    title: "{{files}} verschieben?",
    titleBoth: "{{ebooks}} und {{audiobooks}} verschieben?",
    synced:
      "Ordner, die du synchronisierst, zum Beispiel mit einem E-Reader, werden neu synchronisiert.",
    now: "Jetzt",
    // biome-ignore lint/suspicious/noThenProperty: a translation key, never a function
    then: "Danach",
    confirm: "Speichern und verschieben",
  },
  moving: "{{done}} von {{total}} wird verschoben",
  saved: "Gespeichert",
  notMoved_one:
    "{{count}} Datei konnte nicht verschoben werden. Das Protokoll des Servers nennt den Grund.",
  notMoved_other:
    "{{count}} Dateien konnten nicht verschoben werden. Das Protokoll des Servers nennt den Grund.",
  checking: "Dateien werden geprüft …",
  errors: {
    filesMoving:
      "Nichts wurde gespeichert, weil gerade Dateien verschoben wurden. Speichere erneut, sobald das fertig ist.",
    invalidPattern:
      "Der Server nimmt diese Muster nicht an. Lade die Seite neu.",
  },
  problems: {
    empty: "Gib ein Muster ein oder wähle einen Aufbau.",
    tooLong: "Ein Muster hat höchstens 200 Zeichen.",
    brace: "Einer Klammer fehlt das Gegenstück.",
    severalWords: "In ein Klammerpaar passt nur ein Wort: {{part}}",
    unknownWord: "Das Wort {{part}} gibt es nicht.",
    use: "{{word}} verwenden",
    slashInBraces: "Setze den / außerhalb der Klammern: {{part}}",
    noTitle: "Füge {title} ein, damit jedes Buch einen eigenen Namen hat.",
    noFolder:
      "Füge nach {title} einen / ein, damit sich die Dateien einen Ordner teilen.",
    noTrack: "Füge {track} ein, damit jede Datei einen eigenen Namen hat.",
    trackBeforeFolder: "Setze {{part}} hinter den Ordner mit {title}.",
  },
} satisfies Translation<"file-patterns">;
