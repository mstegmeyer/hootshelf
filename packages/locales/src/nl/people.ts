import type { Translation } from "../types.ts";

export default {
  title: "Personen",
  addBorrowed: "Geleend boek toevoegen",
  away: {
    title: "Boeken die van huis zijn",
    overdue: "{{count}} te laat",
    empty: "Alle boeken zijn thuis.",
    showAll: "Alle {{count}} tonen",
  },
  has: {
    since: "Heeft <1>{{title}}</1> sinds {{date}}",
    sinceToday: "Heeft <1>{{title}}</1> sinds vandaag",
    due: "Heeft <1>{{title}}</1> sinds {{date}}, uiterlijk terug op {{due}}",
    dueSinceToday:
      "Heeft <1>{{title}}</1> sinds vandaag, uiterlijk terug op {{due}}",
    overdue_one:
      "Heeft <1>{{title}}</1> sinds {{date}}, <2>te laat: moest terug op {{due}}, {{count}} dag geleden</2>",
    overdue_other:
      "Heeft <1>{{title}}</1> sinds {{date}}, <2>te laat: moest terug op {{due}}, {{count}} dagen geleden</2>",
  },
  lentUs: {
    since: "Heeft <1>{{title}}</1> op {{date}} aan je uitgeleend",
    sinceToday: "Heeft <1>{{title}}</1> vandaag aan je uitgeleend",
    due: "Heeft <1>{{title}}</1> aan je uitgeleend, uiterlijk terug op {{due}}",
    overdue_one:
      "Heeft <1>{{title}}</1> aan je uitgeleend, <2>te laat: moest terug op {{due}}, {{count}} dag geleden</2>",
    overdue_other:
      "Heeft <1>{{title}}</1> aan je uitgeleend, <2>te laat: moest terug op {{due}}, {{count}} dagen geleden</2>",
  },
  itsPlace: "Zijn plek: {{place}}",
  home: {
    title: "Thuis",
    invite: "Iemand uitnodigen",
    you: "Jij",
    reads: "Leest {{title}}",
    readsNothing: "Leest nu niets",
    youRead: "Je leest {{title}}",
    youReadNothing: "Je leest nu niets",
  },
  wishes: "Wat iedereen wenst",
  noWishes: "Niemand heeft een boek op de verlanglijst.",
  nothing: "Hebben nu niets van jou",
  returned: {
    everything: "Alles wat terugkwam",
  },
  person: {
    lend: "{{name}} een boek lenen",
    delete: "{{name}} verwijderen",
    exists: "Er is al iemand die {{name}} heet",
    renamePress: "Naam van {{name}} wijzigen",
    nameEmpty: "Een naam mag niet leeg zijn.",
  },
  member: {
    finished: "Laatst uitgelezen",
    year: "Alles wat {{name}} in {{year}} las",
    yearYou: "Alles wat je in {{year}} las",
  },
  wishlist: {
    title: "Je verlanglijst",
    add: "Wens toevoegen",
  },
  history: "Eerder uitgeleend",
} satisfies Translation<"people">;
