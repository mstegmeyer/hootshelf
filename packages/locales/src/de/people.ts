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
  has: {
    since: "Hat <1>{{title}}</1> seit dem {{date}}",
    sinceToday: "Hat <1>{{title}}</1> seit heute",
    due: "Hat <1>{{title}}</1> seit dem {{date}}, zurück bis zum {{due}}",
    dueSinceToday: "Hat <1>{{title}}</1> seit heute, zurück bis zum {{due}}",
    overdue_one:
      "Hat <1>{{title}}</1> seit dem {{date}}, <2>überfällig: fällig war es am {{due}}, vor {{count}} Tag</2>",
    overdue_other:
      "Hat <1>{{title}}</1> seit dem {{date}}, <2>überfällig: fällig war es am {{due}}, vor {{count}} Tagen</2>",
  },
  lentUs: {
    since: "Hat dir <1>{{title}}</1> am {{date}} geliehen",
    sinceToday: "Hat dir <1>{{title}}</1> heute geliehen",
    due: "Hat dir <1>{{title}}</1> geliehen, zurück bis zum {{due}}",
    overdue_one:
      "Hat dir <1>{{title}}</1> geliehen, <2>überfällig: fällig war es am {{due}}, vor {{count}} Tag</2>",
    overdue_other:
      "Hat dir <1>{{title}}</1> geliehen, <2>überfällig: fällig war es am {{due}}, vor {{count}} Tagen</2>",
  },
  itsPlace: "Sein Platz: {{place}}",
  home: {
    title: "Zu Hause",
    invite: "Jemanden einladen",
    you: "Du",
    reads: "Liest {{title}}",
    readsNothing: "Liest gerade nichts",
    youRead: "Du liest {{title}}",
    youReadNothing: "Du liest gerade nichts",
  },
  wishes: "Was sich alle wünschen",
  noWishes: "Niemand hat ein Buch auf der Wunschliste.",
  nothing: "Haben gerade nichts von dir",
  returned: {
    everything: "Alles, was zurückkam",
  },
  person: {
    lend: "{{name}} ein Buch leihen",
    delete: "{{name}} löschen",
    exists: "Es gibt schon jemanden namens {{name}}",
    renamePress: "{{name}}, umbenennen",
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
