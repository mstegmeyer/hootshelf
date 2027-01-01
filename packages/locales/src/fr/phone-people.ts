import type { Translation } from "../types.ts";

export default {
  add: "Prêter un livre ou ajouter quelqu’un",
  addBorrowed: "Ajouter un livre emprunté",
  addPerson: "Ajouter quelqu’un",
  nothingAway:
    "Rien n’est prêté, et rien ici n’appartient à quelqu’un d’autre.",
  person: {
    has_one: "a {{count}} livre",
    has_other: "a {{count}} livres",
    lentYou_one: "vous a prêté {{count}} livre",
    lentYou_other: "vous a prêté {{count}} livres",
  },
  card: {
    sinceToday: "Depuis aujourd’hui",
    late_one: "{{count}} jour de retard",
    late_other: "{{count}} jours de retard",
    itsPlace: "Sa place : {{place}}",
    noPlace: "Pas encore de place",
    hasItAgain: "{{name}} l’a récupéré",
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
