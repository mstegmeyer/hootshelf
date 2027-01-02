import type { Translation } from "../types.ts";

export default {
  title: "Trouver ou ajouter",
  scan: "Scanner",
  scanStack: "Scanner une pile",
  scanHint: "Visez un code-barres après l’autre",
  otherWays: "Autres moyens",
  addFile: "Ajouter un fichier de livre numérique ou audio",
  byHandRow: "Saisir un livre à la main",
  lately: "Consultés récemment",
  yours: "Dans votre bibliothèque",
  all_one: "Voir le {{count}} livre",
  all_other: "Les {{count}} livres",
  addHeading: "Ajouter à votre bibliothèque",
  add: "Ajouter",
  addBook: "Ajouter {{title}}",
  searching: "Recherche dans les catalogues…",
  nothing: "Rien qui s’appelle «\u00a0{{q}}\u00a0»",
  nothingHint:
    "Essayez une partie du titre, l’auteur ou le numéro sous le code-barres.",
  enterByHand: "Le saisir à la main",
  offline:
    "Votre serveur est injoignable. Les livres que vous n’avez pas encore pourront être recherchés à son retour.",
  keep: "Garder pour plus tard",
  listed: "Cet ISBN est sur la liste des scans à ajouter.",
  mine_one: "{{count}} livre dans votre bibliothèque",
  mine_other: "{{count}} livres dans votre bibliothèque",
  toAdd_one: "{{count}} à ajouter",
  toAdd_other: "{{count}} à ajouter",
  removeText: "Retirer la recherche «\u00a0{{q}}\u00a0»",
  where: {
    reading: "En cours de lecture",
    onPhone: "Sur ce téléphone",
    ebook: "Livre numérique",
    audiobook: "Livre audio",
  },
} satisfies Translation<"find">;
