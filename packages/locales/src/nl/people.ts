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
  counts: {
    has_one: "heeft {{count}} boek",
    has_other: "heeft {{count}} boeken",
    lentYou_one: "heeft {{count}} boek aan je uitgeleend",
    lentYou_other: "heeft {{count}} boeken aan je uitgeleend",
  },
  card: {
    sinceToday: "Sinds vandaag",
    late_one: "{{count}} dag te laat",
    late_other: "{{count}} dagen te laat",
    itsPlace: "Hoort hier: {{place}}",
    noPlace: "Heeft nog geen plek",
    hasItAgain: "{{name}} heeft het weer",
  },
  home: {
    title: "Huishouden",
    invite: "Iemand uitnodigen",
    you: "Jij",
    reads: "Leest {{title}}",
    readsNothing: "Leest nu niets",
    youRead: "Je leest {{title}}",
    youReadNothing: "Je leest nu niets",
  },
  wishes: "Alle verlanglijsten",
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
