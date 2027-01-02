import type { Translation } from "../types.ts";

export default {
  add: "Prêter un livre ou ajouter quelqu’un",
  addBorrowed: "Ajouter un livre emprunté",
  addPerson: "Ajouter quelqu’un",
  house: "À la maison",
  nothingAway:
    "Rien n’est prêté, et rien ici n’appartient à quelqu’un d’autre.",
  card: {
    has: "{{name}} a {{title}}",
    youHave: "{{name}} vous a prêté {{title}}",
    late_one: "{{count}} jour de retard",
    late_other: "{{count}} jours de retard",
    dueBack: "Retour prévu le {{date}}",
    goesBack: "À rendre le {{date}}",
    remind: "Relancer {{name}}",
    isBack: "{{title}} est de retour",
    itsPlace: "Sa place : {{place}}",
    noPlace: "Pas encore de place",
    hasItAgain: "{{name}} l’a récupéré",
    since: "Depuis le {{date}}",
    someoneElse: "C’était quelqu’un d’autre",
    cameBack: "Il est revenu un autre jour",
    deleteEntry: "Supprimer cette entrée",
    returnedOn: "Rendu le {{date}}",
    dueMoved: "La date de retour passe aussi au {{date}}",
  },
  before: {
    title: "Personnes à qui vous avez déjà prêté",
    last: "la dernière fois en {{month}}",
    lastOn: "dernier prêt : {{date}}",
    never: "aucun prêt pour l’instant",
  },
  contact: {
    lend: "Prêter un livre à {{name}}",
    delete: "Supprimer {{name}}",
    exists: "Quelqu’un s’appelle déjà {{name}}",
    gone: "Cette personne n’est plus dans votre liste.",
  },
  member: {
    finished: "Terminés récemment",
    year: "Tout ce que {{name}} a lu en {{year}}",
    gone: "Cette personne ne fait plus partie de votre foyer.",
  },
  wishlist: {
    title: "Votre liste d’envies",
    explain:
      "Ce que vous aimeriez recevoir. On peut l’ouvrir sans avoir de compte.",
  },
  history: "Anciens prêts",
} satisfies Translation<"phone-people">;
