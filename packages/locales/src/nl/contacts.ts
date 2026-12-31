import type { Translation } from "../types.ts";

export default {
  title: "Personen",
  explain:
    "Personen aan wie je uitleent of van wie je leent, zijn alleen namen. Ze hebben geen account nodig.",
  none: "Nog niemand.",
  has: "Heeft {{count}} van jouw boeken",
  lentYou: "heeft {{count}} aan jou uitgeleend",
  onlyLentYou: "Heeft {{count}} aan jou uitgeleend",
  noLoans: "Geen lopende uitleningen",
  add: "Persoon toevoegen",
  addSubmit: "Toevoegen",
  name: "Naam",
  menu: "Meer voor {{name}}",
  rename: "Naam wijzigen",
  renameTitle: "Naam van {{name}} wijzigen",
  save: "Opslaan",
  delete: "Verwijderen",
  deleteTitle: "{{name}} verwijderen?",
  deleteText:
    "Je kunt alleen personen verwijderen die geen uitleningen hebben, ook geen teruggebrachte.",
  inUse: "{{name}} komt nog voor in uitleningen en kan niet worden verwijderd.",
  hasLoans:
    "Er zijn nog uitleningen met deze persoon, lopende of teruggebrachte.",
  deleted: "{{name}} verwijderd",
  exists: "Er is al een persoon met deze naam.",
  picker: {
    find: "Persoon zoeken of toevoegen",
    someoneElse: "Iemand anders…",
    add: "Nieuwe persoon “{{name}}”",
    recent: "Laatste leningen",
    everyone: "Iedereen",
    label: "Persoon",
    newPerson: "Nieuwe persoon",
  },
} satisfies Translation<"contacts">;
