import type { Translation } from "../types.ts";

export default {
  menu: "Transkript…",
  title: "Transkript",
  intro:
    "Mit einem Transkript kannst du in diesem Hörbuch nach einer Stelle suchen und von dort aus hören.",
  format:
    "Lade eine WebVTT-Datei (.vtt) hoch, wie sie whisper.cpp und die meisten Programme schreiben: eine für das ganze Hörbuch oder eine für jede seiner Dateien.",
  upload: "Transkript hochladen",
  uploadAnother: "Anderes hochladen",
  added_one: "Hinzugefügt am {{date}} · {{formatted}} Zeile",
  added_other: "Hinzugefügt am {{date}} · {{formatted}} Zeilen",
  noCopy:
    "Es liegt nur in der Datenbank von Hootshelf: Neben den Audiodateien hat schon eine andere Datei den Namen, den es bräuchte, oder in den Ordner kann nicht geschrieben werden.",
  download: "Herunterladen (VTT)",
  remove: "Entfernen",
  removeTitle: "Das Transkript entfernen?",
  removeText:
    "Dann kann niemand mehr in diesem Hörbuch nach einer Stelle suchen. Das Hörbuch bleibt.",
  chosen: "Stimmt das so?",
  wholeBook: "Ganzes Hörbuch",
  lines_one: "{{formatted}} Zeile",
  lines_other: "{{formatted}} Zeilen",
  noLines: "keine Zeilen",
  replaces: "Das ersetzt das vorhandene Transkript.",
  save: "Transkript speichern",
  chooseOthers: "Andere Dateien auswählen",
  saved: "Transkript gespeichert",
  refused: {
    unknownLength:
      "Hootshelf konnte nicht lesen, wie lang „{{track}}“ ist. Die Zeiten danach wären also falsch. Dieses Hörbuch kann kein Transkript bekommen.",
    wrongNumber_one:
      "Dieses Hörbuch hat eine Datei, und du hast {{files}} ausgewählt. Wähle ein Transkript aus.",
    wrongNumber_other:
      "Dieses Hörbuch hat {{formatted}} Dateien, und du hast {{files}} ausgewählt. Wähle ein Transkript für alles oder eins für jede Datei.",
    notWebVtt: "„{{file}}“ ist keine WebVTT-Datei.",
    noLines: "„{{file}}“ hat keine Zeilen.",
    afterEnd:
      "„{{file}}“ hat eine Zeile bei {{start}}, aber die Aufnahme endet bei {{end}}. Gehört das Transkript zu einem anderen Hörbuch?",
    replaced:
      "Dieses Hörbuch wurde inzwischen ersetzt. Schließe das Fenster und versuche es noch einmal.",
    tooLarge: "Diese Dateien sind zu groß.",
  },
  replaceAudiobook:
    "Falls es ein Transkript hat, wird auch das entfernt, außer die neuen Dateien bringen eines mit.",
  search: "Im Hörbuch suchen",
  searchField: "Eine Stelle, an die du dich erinnerst",
  searchAll: "In Hörbüchern suchen",
  inAudiobooks: "In Hörbüchern",
  showAll: "Alle anzeigen",
  nothing: "Keine Stelle gefunden.",
  typeMore: "Gib mindestens drei Buchstaben ein.",
  tooMany:
    "Das sind die ersten {{formatted}}. Füge ein Wort hinzu, um weniger zu sehen.",
  playFrom: "Ab {{time}} abspielen",
} satisfies Translation<"transcripts">;
