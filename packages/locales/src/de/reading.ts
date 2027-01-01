import type { Translation } from "../types.ts";

export default {
  title: "Lesen",
  subtitle_one: "{{name}} · {{count}} Buch {{year}} gelesen",
  subtitle_other: "{{name}} · {{count}} Bücher {{year}} gelesen",
  statuses: {
    want: "Will ich lesen",
    reading: "Lese ich",
    read: "Gelesen",
    // The soft hyphen lets the word break in the narrow buttons on phones.
    abandoned: "Abge\u00adbrochen",
  },
  page: "Seite {{page}}",
  pageOf: "Seite {{page}} von {{total}}",
  timeOf: "{{time}} von {{total}}",
  percent: "{{percent}} %",
  notInLibrary: "Nicht in der Bibliothek",
  borrowedFrom: "Geliehen von {{name}}",
  showAll: "Alle anzeigen",
  showLess: "Weniger anzeigen",
  loadMore: "Mehr laden",
  movedToast: {
    page: "„{{title}}“ ist auf Seite {{page}}",
    time: "„{{title}}“ ist bei {{time}}",
  },
  finishedToast: {
    marked: "„{{title}}“ als gelesen markiert",
    markedOnly: "„{{title}}“ als gelesen markiert. {{reason}}",
    undo: "Rückgängig",
    rate: "Bewerten",
  },
  abandonedToast: {
    marked: "„{{title}}“ abgebrochen",
  },
  notSavedToast: {
    message:
      "Nicht gespeichert für „{{title}}“: {{place}}. Ein Eintrag von heute ist weiter.",
    openBook: "Buch öffnen",
  },
  format: {
    question: "Wie hast du es gelesen?",
    readAs: "Gelesen als",
  },
  review: {
    title: "Bewertung, Notiz, Format und Daten",
    rating: "Deine Bewertung",
    stars: "{{rating}} von 5 Sternen",
    note: "Notiz",
    noteAndDates: "Notiz, Format und Daten",
    dateUnknown: "Datum unbekannt",
    visible: "Deine Bewertung und Notiz sind für alle im Haushalt sichtbar.",
  },
  book: {
    title: "Lesen",
    notSet: "Nicht gesetzt",
    status: "Lesestatus",
    clear: "Status entfernen",
    cleared: "Status entfernt",
    statusOf: "Dein Status zu „{{title}}“",
    more: "Mehr zu deinem Lesestatus",
    wantSince: "Auf deiner Liste seit {{date}}",
    updateProgress: "Fortschritt eintragen",
    started: "Begonnen am {{date}}",
    startedUndated: "Beginn unbekannt",
    finishedOn: "Beendet am {{date}}",
    finishedUndated: "Beendet, Datum unbekannt",
    startedEndUnknown: "Begonnen am {{date}}, Ende unbekannt",
    notFinished: "Doch noch nicht beendet",
    notFinishedTitle: "Noch nicht beendet?",
    notFinishedText:
      "Damit werden deine Bewertung, deine Notiz und das Enddatum entfernt.",
    notFinishedDone: "Steht wieder auf „Lese ich“",
    stoppedOn: "Abgebrochen am {{date}}",
    sinceDay: "Seit {{date}}",
    sinceToday: "Seit heute am Lesen",
    stoppedToday:
      "Heute abgebrochen. Es bleibt in deinem Journal, und du kannst es wieder aufnehmen.",
    noProgress: "Noch kein Fortschritt eingetragen",
    history_one: "Schon einmal gelesen",
    history_other: "Schon {{count}}-mal gelesen",
    historyFinished: ", beendet im {{month}}",
  },
  buy: {
    link: "Dieses Buch kaufen",
    note: "Öffnet eine Webseite mit Links zu mehreren Buchshops. Bei Käufen über einige davon erhält der Entwickler eine Provision.",
    url: "https://hootshelf.com/de/buy/?isbn={{isbn}}",
  },
  household: {
    title: "Haushalt",
    readOn: "Gelesen, beendet im {{month}}",
    readingSince: "Liest seit {{date}}",
    readingNow: "Gerade am Lesen",
    empty: "Noch keine Leseaktivität im Haushalt.",
    showMore: "Mehr anzeigen",
    activity: {
      started: "{{name}} hat <1>{{title}}</1> begonnen",
      finished: "{{name}} hat <1>{{title}}</1> beendet",
      abandoned: "{{name}} hat <1>{{title}}</1> abgebrochen",
      added: "{{name}} hat <1>{{title}}</1> hinzugefügt",
      addedTwo:
        "{{name}} hat <1>{{first}}</1> und <2>{{second}}</2> hinzugefügt",
      addedMany_one:
        "{{name}} hat <1>{{first}}</1>, <2>{{second}}</2> und {{count}} weiteres Buch hinzugefügt",
      addedMany_other:
        "{{name}} hat <1>{{first}}</1>, <2>{{second}}</2> und {{count}} weitere Bücher hinzugefügt",
      ownStarted: "Du hast <1>{{title}}</1> begonnen",
      ownFinished: "Du hast <1>{{title}}</1> beendet",
      ownAbandoned: "Du hast <1>{{title}}</1> abgebrochen",
      ownAdded: "Du hast <1>{{title}}</1> hinzugefügt",
      ownAddedTwo: "Du hast <1>{{first}}</1> und <2>{{second}}</2> hinzugefügt",
      ownAddedMany_one:
        "Du hast <1>{{first}}</1>, <2>{{second}}</2> und {{count}} weiteres Buch hinzugefügt",
      ownAddedMany_other:
        "Du hast <1>{{first}}</1>, <2>{{second}}</2> und {{count}} weitere Bücher hinzugefügt",
    },
  },
  progress: {
    title: "Fortschritt eintragen",
    page: "Ich bin auf Seite",
    of: "von {{total}}",
    totalPages: "Seitenzahl",
    totalPagesHint:
      "Für das Buch ist noch keine Seitenzahl eingetragen; sie wird beim Buch gespeichert.",
    percent: "{{percent}} %",
    unit: "Eintragen als",
    unitPage: "Seite",
    unitTime: "Zeit",
    time: "Erreichte Zeit",
    sinceTime: "{{amount}} seit dem letzten Mal",
    since_one: "{{count}} Seite seit dem letzten Mal",
    since_other: "{{count}} Seiten seit dem letzten Mal",
    beyondLastPage_one:
      "Das Buch hat {{count}} Seite. Hat deine Ausgabe mehr, ändere die Seitenzahl unter „Angaben bearbeiten“.",
    beyondLastPage_other:
      "Das Buch hat {{count}} Seiten. Hat deine Ausgabe mehr, ändere die Seitenzahl unter „Angaben bearbeiten“.",
    date: "Gelesen am",
    finished: "Ich habe das Buch beendet",
    outranked:
      "{{place}} vom {{date}} bleibt dein Fortschritt, weil der Eintrag später oder weiter ist. Entferne ihn unten, um weniger einzutragen.",
    entries: "Bisher eingetragen",
    entriesHint:
      "Entferne einen falschen Eintrag und trage dann den richtigen ein.",
    entryCount_one: "{{count}} Eintrag",
    entryCount_other: "{{count}} Einträge",
    removeEntry: "{{place}} vom {{date}} entfernen",
    entryRemoved: "{{place}} entfernt",
  },
  finishDate: {
    date: "Beendet am",
  },
  refused: {
    notReading: "Du liest dieses Buch nicht mehr.",
    beyondLastPage_one:
      "Das Buch hat nur {{count}} Seite. Hat deine Ausgabe mehr, ändere die Seitenzahl unter „Angaben bearbeiten“.",
    beyondLastPage_other:
      "Das Buch hat nur {{count}} Seiten. Hat deine Ausgabe mehr, ändere die Seitenzahl unter „Angaben bearbeiten“.",
    finished: "Ein beendetes Buch kann nicht abgebrochen werden.",
    beyondEnd: "Das Hörbuch ist nur {{total}} lang.",
    invalid: "Prüf die Seitenzahlen.",
    notFinished: "Das Buch ist nicht mehr als gelesen markiert.",
    endsBeforeStart: "Das Enddatum kann nicht vor dem Beginn liegen.",
  },
  tabs: {
    label: "Leselisten",
    reading: "Lese ich",
    want: "Will ich lesen",
    finished: "Gelesen",
    // See statuses.abandoned.
    abandoned: "Abge\u00adbrochen",
  },
  current: {
    title: "Lese ich gerade",
  },
  want: {
    title: "Will ich lesen",
    borrowed: "Geliehen",
    empty: "Nichts auf deiner Liste ist in Reichweite.",
    menu: "Mehr zu {{title}}",
  },
  wishlist: {
    title: "Wunschliste",
    empty: "Deine Wunschliste ist leer.",
  },
  finished: {
    title: "Gelesen",
    undated: "Ohne Datum",
    inLibrary: "In der Bibliothek",
    empty: "{{year}} keine Bücher beendet.",
  },
  abandoned: {
    title: "Abgebrochen",
    stopped: "Abgebrochen",
    pickUp: "Wieder aufnehmen",
  },
  changeEntry: "Deinen Eintrag ändern",
} satisfies Translation<"reading">;
