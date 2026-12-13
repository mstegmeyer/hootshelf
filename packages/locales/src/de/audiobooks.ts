import type { Translation } from "../types.ts";

export default {
  section: {
    title: "Hörbuch",
    none: "Noch kein Hörbuch.",
    add: "Hörbuch hinzufügen",
    replace: "Ersetzen",
  },
  file: {
    tracks_one: "{{count}} Datei",
    tracks_other: "{{count}} Dateien",
    missing: "Die Dateien sind nicht mehr im Hörbuch-Ordner.",
  },
  remove: {
    title: "Das Hörbuch entfernen?",
    text: "Seine Dateien werden aus dem Hörbuch-Ordner gelöscht.",
    last: "Seine Dateien werden aus dem Hörbuch-Ordner gelöscht. Es ist die letzte Kopie oder Datei des Buchs, daher verlässt das Buch die Bibliothek; wenn niemand es gelesen oder geliehen hat, wird es gelöscht.",
    submit: "Entfernen",
  },
  add: {
    title: "Ein Hörbuch hinzufügen",
    chooseFiles: "Dateien auswählen",
    chooseFolder: "Ordner auswählen",
    hint: "MP3, M4A oder M4B. Mehrere Dateien werden ein Hörbuch.",
    fromImport: "Aus dem Import-Ordner",
    importEmpty:
      "Nichts wartet. Kopiere ein Hörbuch in den Ordner _import im Hörbuch-Ordner auf dem Server.",
    reading: "Die Dateien werden gelesen …",
    withAudiobook: "Mit dem Hörbuch {{name}} ({{length}})",
    leaveOut: "Hörbuch weglassen",
    replaceTitle: "Das Hörbuch ersetzen?",
    replaceText:
      "Dieses Buch hat schon ein Hörbuch. Beim Ersetzen werden seine Dateien gelöscht; deine Stelle bleibt erhalten.",
  },
  upload: {
    progress: "{{percent}} % hochgeladen",
    file: "Datei {{number}} von {{count}}",
    cancel: "Abbrechen",
    stopped:
      "Der Upload wurde unterbrochen. Wähle dieselben Dateien noch einmal aus, um fortzufahren.",
    continuing: "Ein früherer Upload wird fortgesetzt.",
    unsupported: "Nur MP3-, M4A- und M4B-Dateien können hinzugefügt werden.",
    tooLarge: "Eine Datei ist zu groß.",
    duplicate: "Dieses Hörbuch ist schon in der Bibliothek.",
    incomplete: "Der Upload ist nicht vollständig.",
  },
  downloads: {
    row: "Hörbuch · {{size}}",
  },
  listen: "Anhören",
  continue: "Weiterhören",
  player: {
    play: "Abspielen",
    pause: "Pause",
    back: "15 Sekunden zurück",
    forward: "30 Sekunden vor",
    speed: "Geschwindigkeit",
    chapters: "Kapitel",
    chapter: "Kapitel {{number}}",
    position: "Stelle im Kapitel",
    close: "Den Player schließen",
    openBook: "Das Buch öffnen",
    expand: "Die Player-Steuerung zeigen",
    region: "Hörbuch-Player",
    finish: "Buch beenden",
    ended: "Du hast das Ende erreicht.",
    failed: "Dieses Hörbuch kann gerade nicht abgespielt werden.",
    startListening: "Anfangen zu hören",
    listenAgain: "Noch einmal hören",
    pickUp: "Wieder aufnehmen",
    justLooking: "Nur reinschauen",
    question: {
      start: "Hörst du dieses Buch?",
      startText: "Dann trägt Hootshelf deinen Fortschritt beim Hören ein.",
      again: "Dieses Buch noch einmal hören?",
      pickUp: "Dieses Buch wieder aufnehmen?",
      againText:
        "Dann springt Hootshelf an den Anfang und trägt deinen Fortschritt beim Hören ein.",
    },
  },
} satisfies Translation<"audiobooks">;
