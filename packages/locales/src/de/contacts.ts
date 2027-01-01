import type { Translation } from "../types.ts";

export default {
  title: "Personen",
  explain:
    "Personen, denen du Bücher leihst oder die dir welche leihen, sind nur Namen. Sie brauchen kein Konto.",
  none: "Noch niemand.",
  has: "Hat {{count}} deiner Bücher",
  add: "Person hinzufügen",
  addSubmit: "Hinzufügen",
  name: "Name",
  menu: "Mehr zu {{name}}",
  rename: "Umbenennen",
  renameTitle: "{{name}} umbenennen",
  save: "Speichern",
  delete: "Löschen",
  hasLoans:
    "Es gibt noch Ausleihen mit dieser Person, offene oder zurückgegebene.",
  deleted: "{{name}} gelöscht",
  exists: "Es gibt schon eine Person mit diesem Namen.",
  picker: {
    find: "Person suchen oder hinzufügen",
    someoneElse: "Jemand anderes…",
    label: "Person",
  },
} satisfies Translation<"contacts">;
