import type { Translation } from "../types.ts";

export default {
  title: "Zoeken of toevoegen",
  scan: "Scannen",
  scanStack: "Scan een stapel",
  scanHint: "Richt op de ene streepjescode na de andere",
  otherWays: "Andere manieren",
  addFile: "Een e-book- of luisterboekbestand toevoegen",
  byHandRow: "Een boek met de hand invoeren",
  lately: "Onlangs bekeken",
  yours: "In je bibliotheek",
  all_one: "Toon het {{count}} boek",
  all_other: "Alle {{count}} boeken",
  addHeading: "Aan je bibliotheek toevoegen",
  add: "Toevoegen",
  addBook: "{{title}} toevoegen",
  searching: "Zoeken in de catalogi…",
  nothing: "Niets met de naam “{{q}}”",
  nothingHint:
    "Probeer een deel van de titel, de auteur of het nummer onder de streepjescode.",
  enterByHand: "Met de hand invoeren",
  offline:
    "Je server is niet bereikbaar. Boeken die je nog niet hebt, kun je opzoeken zodra hij terug is.",
  keep: "Bewaren voor later",
  listed: "Dit ISBN staat op de lijst met scans om toe te voegen.",
  mine_one: "{{count}} boek in je bibliotheek",
  mine_other: "{{count}} boeken in je bibliotheek",
  toAdd_one: "{{count}} om toe te voegen",
  toAdd_other: "{{count}} om toe te voegen",
  removeText: "Zoekopdracht “{{q}}” verwijderen",
  where: {
    reading: "Bezig met lezen",
    onPhone: "Op deze telefoon",
    ebook: "E-book",
    audiobook: "Luisterboek",
  },
} satisfies Translation<"find">;
