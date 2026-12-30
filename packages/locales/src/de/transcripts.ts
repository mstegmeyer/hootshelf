import type { Translation } from "../types.ts";

export default {
  add: "Transkript hinzufügen",
  manage: "Transkript verwalten",
  title: "Transkript",
  intro:
    "Mit einem Transkript kannst du in diesem Hörbuch nach einer Stelle suchen, von dort aus hören und beim Hören mitlesen.",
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
    "Dann kann niemand mehr in diesem Hörbuch nach einer Stelle suchen oder mitlesen. Das Hörbuch bleibt.",
  chosen: "Stimmt das so?",
  wholeBook: "Ganzes Hörbuch",
  lines_one: "{{formatted}} Zeile",
  lines_other: "{{formatted}} Zeilen",
  noLines: "keine Zeilen",
  replaces: "Das ersetzt das vorhandene Transkript.",
  save: "Transkript speichern",
  chooseOthers: "Andere Dateien auswählen",
  saved: "Transkript gespeichert",
  done: "Fertig",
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
  outdatedTitle: "Dieses Hörbuch wurde ersetzt",
  outdatedText:
    "Auf diesem Gerät ist noch das alte. Das neue wird im WLAN von selbst geladen, sobald der Player geschlossen ist. Danach kannst du diese Stelle abspielen.",
  readAlong: {
    action: "Transkript",
    close: "Transkript schließen",
    back: "Zurück zur aktuellen Zeile",
    end: "Bis hierher transkribiert",
  },
  transcribe: {
    action: "In diesem Browser transkribieren",
    continue: "Fortsetzen ({{done}} von {{total}} fertig)",
    language: "Gesprochene Sprache",
    chooseLanguage: "Sprache auswählen",
    model: {
      label: "Sprachmodell",
      best: {
        title: "Beste Qualität",
        text: "Macht die wenigsten Fehler, braucht aber länger und mehr Speicher.",
      },
      small: {
        title: "Klein",
        text: "Schneller und mit weniger Speicher, versteht aber mehr Wörter falsch.",
      },
      maker: "Von {{name}}",
      converter: "Browser-Version von {{name}}",
    },
    energy:
      "Das braucht viel Energie, und das Gerät kann heiß werden. Lass es am Strom.",
    firstTime:
      "Beim ersten Mal werden {{size}} von Hugging Face geladen, und das Modell wird in diesem Browser gespeichert. Die Audiodateien bleiben in deinem Haushalt.",
    mobileData: "Am besten nicht über mobile Daten.",
    loadingModel: "Sprachmodell wird geladen: {{loaded}} von {{total}}",
    running: "Wird transkribiert",
    progress: "{{done}} von {{total}}",
    left: "noch etwa {{time}}",
    keepOpen:
      "Lass diesen Tab offen und den Computer wach. Du kannst Hootshelf weiter benutzen.",
    keepVisible:
      "Lass diesen Tab sichtbar und den Computer wach: Safari pausiert bald, wenn der Tab verborgen oder verdeckt ist. Du kannst Hootshelf weiter benutzen.",
    keepInFront:
      "Lass diese Seite offen und im Vordergrund und den Bildschirm an.",
    stop: "Anhalten",
    waiting: "Dieses Hörbuch kommt als Nächstes dran, nach „{{title}}“.",
    leaveLine: "Aus der Warteschlange nehmen",
    offline:
      "Keine Verbindung zum Server. Die Zeilen werden aufbewahrt und später gesendet.",
    shell: "„{{title}}“ wird transkribiert",
    shellMore_one: "{{formatted}} weiteres in der Warteschlange",
    shellMore_other: "{{formatted}} weitere in der Warteschlange",
    done: "„{{title}}“ ist transkribiert",
    failed: "Das Transkribieren von „{{title}}“ wurde abgebrochen",
    upTo: "Bis {{time}} transkribiert. Diesen Teil kannst du schon durchsuchen.",
    made_one:
      "Im Browser erstellt am {{date}} mit {{model}} · {{formatted}} Zeile",
    made_other:
      "Im Browser erstellt am {{date}} mit {{model}} · {{formatted}} Zeilen",
    again: "Neu transkribieren",
    startOver: "Neu beginnen",
    otherDevice:
      "Dieses Transkript wurde mit {{model}} begonnen, das hier nicht läuft. Setze es auf einem Computer fort oder beginne hier neu. Das ersetzt, was schon fertig ist.",
    modelGone:
      "Dieses Transkript wurde mit {{model}} begonnen, das Hootshelf nicht mehr anbietet. Du kannst nur neu beginnen. Das ersetzt, was schon fertig ist.",
    cannot: {
      noHttps: "Transkribieren braucht eine HTTPS-Verbindung.",
      howHttps: "So richtest du das ein",
      noGraphics:
        "Dieser Browser oder der Grafikchip dieses Geräts kann das Sprachmodell nicht ausführen. Versuch es mit einer aktuellen Version von Chrome, Safari oder Firefox.",
      language:
        "Das Sprachmodell kennt die Sprache dieses Hörbuchs nicht ({{language}}).",
    },
    ended: {
      movedOn:
        "Dieses Transkript wurde an anderer Stelle geändert, deshalb wurde das Transkribieren hier beendet.",
      noModel:
        "Das Sprachmodell konnte nicht geladen werden. Prüfe die Internetverbindung und versuche es noch einmal.",
      unreadable:
        "Dieser Browser kann die Dateien dieses Hörbuchs nicht lesen.",
      broken:
        "Das Transkribieren wurde wegen eines Fehlers beendet. Was fertig ist, ist gespeichert.",
    },
  },
} satisfies Translation<"transcripts">;
