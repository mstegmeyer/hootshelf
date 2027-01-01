import type { Translation } from "../types.ts";

export default {
  add: "Boek uitlenen of iemand toevoegen",
  addBorrowed: "Geleend boek toevoegen",
  addPerson: "Iemand toevoegen",
  house: "In huis",
  nothingAway: "Er is niets uitgeleend, en niets hier is van iemand anders.",
  card: {
    has: "{{name}} heeft {{title}}",
    youHave: "Je hebt {{title}} van {{name}}",
    late_one: "{{count}} dag te laat",
    late_other: "{{count}} dagen te laat",
    dueBack: "Terug op {{date}}",
    goesBack: "Gaat terug op {{date}}",
    remind: "{{name}} herinneren",
    isBack: "{{title}} is terug",
    itsPlace: "Hoort hier: {{place}}",
    noPlace: "Heeft nog geen plek",
    hasItAgain: "{{name}} heeft het weer",
    since: "Sinds {{date}}",
    someoneElse: "Het was iemand anders",
    cameBack: "Het kwam op een andere dag terug",
    deleteEntry: "Dit item verwijderen",
    returnedOn: "Teruggekomen op {{date}}",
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
