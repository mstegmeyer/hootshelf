import type { Translation } from "../types.ts";

export default {
  title: "Personen",
  explain:
    "Personen aan wie je uitleent of van wie je leent, zijn alleen namen. Ze hebben geen account nodig.",
  none: "Nog niemand.",
  has: "Heeft {{count}} van jouw boeken",
  add: "Persoon toevoegen",
  addSubmit: "Toevoegen",
  name: "Naam",
  menu: "Meer voor {{name}}",
  rename: "Naam wijzigen",
  renameTitle: "Naam van {{name}} wijzigen",
  save: "Opslaan",
  delete: "Verwijderen",
  hasLoans:
    "Er zijn nog uitleningen met deze persoon, lopende of teruggebrachte.",
  deleted: "{{name}} verwijderd",
  exists: "Er is al een persoon met deze naam.",
  picker: {
    find: "Persoon zoeken of toevoegen",
    someoneElse: "Iemand anders…",
    label: "Persoon",
  },
} satisfies Translation<"contacts">;
