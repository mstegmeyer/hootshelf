import type { Translation } from "../types.ts";

export default {
  add: "Boek uitlenen of iemand toevoegen",
  addBorrowed: "Geleend boek toevoegen",
  addPerson: "Iemand toevoegen",
  nothingAway: "Er is niets uitgeleend, en niets hier is van iemand anders.",
  person: {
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
  before: {
    title: "Mensen aan wie je al iets uitleende",
    last: "voor het laatst in {{month}}",
    lastOn: "laatste uitlening {{date}}",
    never: "nog geen uitlening",
  },
  contact: {
    lend: "Een boek aan {{name}} uitlenen",
    delete: "{{name}} verwijderen",
    exists: "Er is al iemand die {{name}} heet",
    gone: "Deze persoon staat niet meer in je lijst.",
  },
  member: {
    finished: "Laatst uitgelezen",
    year: "Alles wat {{name}} in {{year}} las",
    gone: "Deze persoon hoort niet meer bij je huishouden.",
  },
  wishlist: {
    title: "Jouw verlanglijst",
    explain: "Wat je graag zou krijgen. Anderen openen hem zonder account.",
  },
  history: "Eerdere uitleningen",
} satisfies Translation<"phone-people">;
