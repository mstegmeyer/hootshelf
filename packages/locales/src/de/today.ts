import type { Translation } from "../types.ts";

export default {
  title: "Heute",
  badge_one: "Heute, {{count}} Sache braucht dich",
  badge_other: "Heute, {{count}} Sachen brauchen dich",
  offline:
    "Dein Server ist nicht erreichbar. Was du tust, wird auf diesem Handy gespeichert.",
  waiting_one:
    "{{count}} Änderung wartet auf diesem Handy. Sie wird gesendet, wenn du zu Hause bist.",
  waiting_other:
    "{{count}} Änderungen warten auf diesem Handy. Sie werden gesendet, wenn du zu Hause bist.",
  pagesToGo_one: "noch {{value}} Seite",
  pagesToGo_other: "noch {{value}} Seiten",
  timeToGo: "noch {{time}}",
  listen: "Hören",
  read: "Lesen",
  logPages: "Seiten eintragen",
  finished: "Ich habe es ausgelesen",
  books: "Bücher, die du liest",
  position: "{{title}}, {{at}} von {{count}}",
  count: "{{at}} von {{count}}",
  none: {
    title: "Kein Buch ist aufgeschlagen",
    text: "Such dir das nächste von dem aus, was du lesen möchtest.",
    choose: "Buch aussuchen",
    add: "Buch hinzufügen",
  },
  needs: {
    late_one: "{{count}} Tag zu spät",
    late_other: "{{count}} Tage zu spät",
    remind: "{{name}} erinnern",
    nothing: "Nichts. Alles Verliehene ist noch in der Zeit.",
    changed:
      "Jemand anders hat diese Ausleihe inzwischen geändert, darum wurde nichts rückgängig gemacht.",
    title: "Wartet auf dich",
    stillHas: "{{name}} hat {{title}} noch",
    youStillHave: "Du hast noch {{title}} von {{name}}",
    lentOn: "Verliehen am {{since}}, fällig am {{due}}",
    borrowedOn: "Ausgeliehen am {{since}}, fällig am {{due}}",
    moreTime: "Mehr Zeit",
    hasMore: "{{name}} hat mehr Zeit",
    youHaveMore: "Du hast mehr Zeit",
    dueBack: "{{title}} soll am {{date}} zurück sein",
    oneWeek: "Eine Woche länger",
    oneMonth: "Einen Monat länger",
    notLater: "Wähle einen Tag ab dem {{date}}.",
    activity_one: "{{count}} Sache zum Ansehen",
    activity_other: "{{count}} Sachen zum Ansehen",
  },
  pace: {
    plain: "Du bist etwa am {{date}} fertig.",
    pages_one:
      "Bei deiner {{value}} Seite am Tag bist du etwa am {{date}} fertig.",
    pages_other:
      "Bei deinen {{value}} Seiten am Tag bist du etwa am {{date}} fertig.",
    time: "Bei deinen {{time}} am Tag bist du etwa am {{date}} fertig.",
  },
  addReading: "Buch hinzufügen, das du liest",
  show: "{{title}} zeigen",
  more_one: "{{count}} weiteres Buch, das du liest",
  more_other: "{{count}} weitere Bücher, die du liest",
  start: "Anfangen",
  newBooks: "Neu im Regal",
  lately: "Zuletzt",
  home: {
    title: "Was die anderen lesen",
    everyone: "Alle",
  },
  goal: {
    pagesLeft_one: "{{value}} Seite bis zu deinem Ziel",
    pagesLeft_other: "{{value}} Seiten bis zu deinem Ziel",
    booksLeft_one: "{{value}} Buch bis zu deinem Ziel",
    booksLeft_other: "{{value}} Bücher bis zu deinem Ziel",
    read: "Du hast {{current}} von {{target}} gelesen.",
    lastDay: "Das Jahr endet heute Nacht.",
    reached: "Du hast dein Ziel erreicht",
    pagesOver:
      "{{value}} Seiten in diesem Jahr, {{over}} mehr als vorgenommen.",
    booksOver:
      "{{value}} Bücher in diesem Jahr, {{over}} mehr als vorgenommen.",
    pagesEven: "{{value}} Seiten in diesem Jahr, genau wie vorgenommen.",
    booksEven: "{{value}} Bücher in diesem Jahr, genau wie vorgenommen.",
  },
  house: {
    finished: "{{name}} hat {{title}} {{when}} ausgelesen",
    started: "{{name}} hat {{title}} {{when}} angefangen",
    abandoned: "{{name}} hat {{title}} {{when}} abgebrochen",
    added: "{{name}} hat {{title}} {{when}} hinzugefügt",
    addedMany: "{{name}} hat {{when}} {{count}} Bücher hinzugefügt",
    onWeekday: "am {{day}}",
    onDate: "am {{day}}",
  },
} satisfies Translation<"today">;
