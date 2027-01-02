import type { Translation } from "../types.ts";

export default {
  title: "Finden oder hinzufügen",
  scan: "Scannen",
  scanStack: "Einen Stapel scannen",
  scanHint: "Halte einen Strichcode nach dem anderen davor",
  otherWays: "Andere Wege",
  addFile: "E-Book- oder Hörbuchdatei hinzufügen",
  byHandRow: "Buch von Hand eingeben",
  lately: "Kürzlich angesehen",
  yours: "In deiner Bibliothek",
  all_one: "{{count}} Buch zeigen",
  all_other: "Alle {{count}} Bücher",
  addHeading: "Zur Bibliothek hinzufügen",
  add: "Hinzufügen",
  addBook: "{{title}} hinzufügen",
  searching: "Kataloge werden durchsucht…",
  nothing: "Nichts namens „{{q}}“",
  nothingHint:
    "Versuche es mit einem Teil des Titels, dem Autor oder der Nummer unter dem Strichcode.",
  enterByHand: "Von Hand eingeben",
  offline:
    "Dein Server ist nicht erreichbar. Bücher, die du noch nicht hast, können nachgeschlagen werden, sobald er wieder da ist.",
  keep: "Für später merken",
  listed: "Diese ISBN steht auf der Liste der Scans zum Hinzufügen.",
  mine_one: "{{count}} Buch in deiner Bibliothek",
  mine_other: "{{count}} Bücher in deiner Bibliothek",
  toAdd_one: "{{count}} zum Hinzufügen",
  toAdd_other: "{{count}} zum Hinzufügen",
  removeText: "Suche „{{q}}“ entfernen",
  where: {
    reading: "Wird gelesen",
    onPhone: "Auf diesem Telefon",
    ebook: "E-Book",
    audiobook: "Hörbuch",
  },
} satisfies Translation<"find">;
