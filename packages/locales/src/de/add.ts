import type { Translation } from "../types.ts";

const add = {
  back: "Zurück zu den Ergebnissen",
  another: "Weiteres hinzufügen",
  keep: {
    switch: "Weiter hinzufügen",
    next: "Das nächste: Titel oder ISBN",
    tray: "Gerade hinzugefügt",
    adding: "Wird hinzugefügt…",
  },
  where: {
    here: "Deins, in {{place}}",
    noPlace: "Deins, ohne Ort",
    lent: "Deins, {{person}} hat es",
    ebook: "Deins, als E-Book",
    audiobook: "Deins, als Hörbuch",
    borrowed: "Von {{person}} geliehen",
  },
  edition: {
    ask: "Welches hast du in der Hand?",
    mine: "Dieses hast du",
    other: "Es ist ein anderes Buch",
    choose: "Wähle zuerst das, das du hast.",
    pages_one: "{{count}} Seite",
    pages_other: "{{count}} Seiten",
  },
  whose: {
    ours_one: "Gehört uns",
    ours_other: "Gehören uns",
    more: "Noch ein Exemplar",
    wishlist: "Wunschliste",
    is_one: "Dieses Buch ist",
    is_other: "Diese Bücher sind",
    where_one: "Wohin kommt es?",
    where_other: "Wohin kommen sie?",
    without: "Ohne Ort",
    elsewhere: "Anderer Ort",
    who_one: "Wem gehört es?",
    who_other: "Wem gehören sie?",
    wishHint:
      "Es kommt auf deine Wunschliste, die andere sehen, wenn du sie teilst. Es zählt nicht als deines.",
  },
  more: {
    title: "Mehr",
    reading: "Ich lese es",
    series: "Reihe",
    position: "Nummer in der Reihe",
  },
  byHand: {
    noTitle: "Gib dem Buch zuerst einen Titel.",
  },
  file: {
    goesWithChosen: "{{name}} gehört zu dem Buch, das du wählst",
    leftOut_one:
      "Nur E-Books und Audiodateien lassen sich hinzufügen. {{names}} wurde ausgelassen.",
    leftOut_other:
      "Nur E-Books und Audiodateien lassen sich hinzufügen. {{names}} wurden ausgelassen.",
    next: "Weiter: {{name}}",
    nextMore_one: "Weiter: {{name}}, {{count}} weitere",
    nextMore_other: "Weiter: {{name}}, {{count}} weitere",
    folderHint:
      "Für einen ganzen Ordner schau unter Einstellungen, Dateien nach.",
    goesWith: "{{name}} gehört zu {{title}}",
    dropped: "{{name}} wurde nicht hinzugefügt",
  },
  button: {
    place: "Zu {{place}} hinzufügen",
    library: "Zur Bibliothek hinzufügen",
    borrowed: "Als geliehen von {{person}} hinzufügen",
    borrowedNobody: "Als geliehen hinzufügen",
    wish: "Auf meine Wunschliste",
  },
  done: {
    place: "In {{place}}",
    library: "In deiner Bibliothek",
    borrowed: "Geliehen",
    wish: "Auf deiner Wunschliste",
    kept: "Für später gemerkt",
  },
  added: {
    place: "{{title}} steht jetzt in {{place}}",
    library: "{{title}} ist in deiner Bibliothek",
    borrowed: "{{title}} ist von {{person}} geliehen",
    wish: "{{title}} steht auf deiner Wunschliste",
    noStatus: "{{message}}. Es ist nicht als „lese ich“ markiert.",
  },
} satisfies Translation<"add">;

export default add;
