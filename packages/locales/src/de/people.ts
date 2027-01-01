import type { Translation } from "../types.ts";

export default {
  title: "Personen",
  addBorrowed: "Geliehenes Buch hinzufügen",
  away: {
    title: "Bücher, die unterwegs sind",
    overdue: "{{count}} überfällig",
    empty: "Alle Bücher sind zu Hause.",
    showAll: "Alle {{count}} anzeigen",
  },
  counts: {
    has_one: "hat {{count}} Buch",
    has_other: "hat {{count}} Bücher",
    lentYou_one: "hat dir {{count}} Buch geliehen",
    lentYou_other: "hat dir {{count}} Bücher geliehen",
  },
  card: {
    sinceToday: "Seit heute",
    late_one: "{{count}} Tag zu spät",
    late_other: "{{count}} Tage zu spät",
    itsPlace: "Gehört nach: {{place}}",
    noPlace: "Hat noch keinen Ort",
    hasItAgain: "{{name}} hat es wieder",
  },
  home: {
    title: "Haushalt",
    invite: "Jemanden einladen",
    you: "Du",
    reads: "Liest {{title}}",
    readsNothing: "Liest gerade nichts",
    youRead: "Du liest {{title}}",
    youReadNothing: "Du liest gerade nichts",
  },
  wishes: "Alle Wunschlisten",
  noWishes: "Niemand hat ein Buch auf der Wunschliste.",
  nothing: "Haben gerade nichts von dir",
  returned: {
    everything: "Alles, was zurückkam",
  },
  person: {
    lend: "{{name}} ein Buch leihen",
    delete: "{{name}} löschen",
    exists: "Es gibt schon jemanden namens {{name}}",
    renamePress: "{{name}} umbenennen",
    nameEmpty: "Ein Name darf nicht leer sein.",
  },
  member: {
    finished: "Zuletzt beendet",
    year: "Alles, was {{name}} {{year}} gelesen hat",
    yearYou: "Alles, was du {{year}} gelesen hast",
  },
  wishlist: {
    title: "Deine Wunschliste",
    add: "Wunsch hinzufügen",
  },
  history: "Früher verliehen",
} satisfies Translation<"people">;
