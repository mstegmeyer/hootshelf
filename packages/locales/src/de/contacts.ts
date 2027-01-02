import type { Translation } from "../types.ts";

export default {
  title: "Personen",
  explain:
    "Personen, denen du Bücher leihst oder die dir welche leihen, sind nur Namen. Sie brauchen kein Konto.",
  none: "Noch niemand.",
  has: "Hat {{count}} deiner Bücher",
  lentYou: "hat dir {{count}} geliehen",
  onlyLentYou: "Hat dir {{count}} geliehen",
  noLoans: "Keine offenen Ausleihen",
  add: "Person hinzufügen",
  addSubmit: "Hinzufügen",
  name: "Name",
  menu: "Mehr zu {{name}}",
  rename: "Umbenennen",
  renameTitle: "{{name}} umbenennen",
  save: "Speichern",
  delete: "Löschen",
  deleteTitle: "{{name}} löschen?",
  deleteText:
    "Nur Personen ohne Ausleihen, offene oder zurückgegebene, können gelöscht werden.",
  inUse: "{{name}} kommt noch in Ausleihen vor und kann nicht gelöscht werden.",
  hasLoans:
    "Es gibt noch Ausleihen mit dieser Person, offene oder zurückgegebene.",
  deleted: "{{name}} gelöscht",
  exists: "Es gibt schon eine Person mit diesem Namen.",
  picker: {
    find: "Person suchen oder hinzufügen",
    someoneElse: "Jemand anderes…",
    add: "Neue Person „{{name}}“",
    recent: "Letzte Ausleihen",
    everyone: "Alle",
    label: "Person",
    newPerson: "Neue Person",
  },
} satisfies Translation<"contacts">;
