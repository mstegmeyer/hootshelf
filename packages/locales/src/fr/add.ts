import type { Translation } from "../types.ts";

const add = {
  back: "Retour aux résultats",
  another: "Ajouter un autre",
  keep: {
    switch: "Continuer à ajouter",
    next: "Le suivant : titre ou ISBN",
    tray: "Ajoutés à l’instant",
    adding: "Ajout en cours…",
  },
  where: {
    here: "À vous, sur {{place}}",
    noPlace: "À vous, sans lieu",
    lent: "À vous, chez {{person}}",
    ebook: "À vous, en livre numérique",
    audiobook: "À vous, en livre audio",
    borrowed: "Emprunté à {{person}}",
  },
  edition: {
    ask: "Lequel avez-vous en main ?",
    mine: "Vous avez celui-ci",
    other: "C’est un autre livre",
    choose: "Choisissez d’abord celui que vous avez.",
    pages_one: "{{count}} page",
    pages_other: "{{count}} pages",
  },
  whose: {
    ours_one: "Il est à nous",
    ours_other: "À nous",
    more: "Un exemplaire de plus",
    wishlist: "Liste de souhaits",
    is_one: "Ce livre est",
    is_other: "Ces livres sont",
    where_one: "Où va-t-il ?",
    where_other: "Où vont-ils ?",
    without: "Sans lieu",
    elsewhere: "Autre lieu",
    who_one: "À qui est-il ?",
    who_other: "À qui sont-ils ?",
    wishHint:
      "Il va sur votre liste de souhaits, que les autres voient si vous la partagez. Il ne compte pas comme le vôtre.",
  },
  more: {
    title: "Plus",
    reading: "Je le lis",
    series: "Série",
    position: "Numéro dans la série",
  },
  byHand: {
    noTitle: "Donnez d’abord un titre au livre.",
  },
  file: {
    goesWithChosen: "{{name}} va avec le livre que vous choisissez",
    leftOut_one:
      "Seuls les livres numériques et les fichiers audio peuvent être ajoutés. {{names}} a été laissé de côté.",
    leftOut_other:
      "Seuls les livres numériques et les fichiers audio peuvent être ajoutés. {{names}} ont été laissés de côté.",
    next: "Suivant\u00a0: {{name}}",
    nextMore_one: "Suivant\u00a0: {{name}}, encore {{count}}",
    nextMore_other: "Suivant\u00a0: {{name}}, encore {{count}}",
    folderHint: "Pour un dossier entier, voyez dans Réglages, Fichiers.",
    goesWith: "{{name}} va avec {{title}}",
    dropped: "{{name}} n’a pas été ajouté",
  },
  button: {
    place: "Ajouter à {{place}}",
    library: "Ajouter à votre bibliothèque",
    borrowed: "Ajouter comme emprunté à {{person}}",
    borrowedNobody: "Ajouter comme emprunté",
    wish: "Mettre sur ma liste de souhaits",
  },
  done: {
    place: "Sur {{place}}",
    library: "Dans votre bibliothèque",
    borrowed: "Emprunté",
    wish: "Sur votre liste de souhaits",
    kept: "Gardé pour plus tard",
  },
  added: {
    place: "{{title}} est sur {{place}}",
    library: "{{title}} est dans votre bibliothèque",
    borrowed: "{{title}} est emprunté à {{person}}",
    wish: "{{title}} est sur votre liste de souhaits",
    noStatus: "{{message}}. Il n’est pas marqué comme en cours de lecture.",
  },
} satisfies Translation<"add">;

export default add;
