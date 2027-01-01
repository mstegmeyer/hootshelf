import type { Translation } from "../types.ts";

export default {
  title: "Personnes",
  addBorrowed: "Ajouter un livre emprunté",
  away: {
    title: "Livres absents de la maison",
    overdue: "{{count}} en retard",
    empty: "Tous les livres sont à la maison.",
    showAll: "Tout afficher ({{count}})",
  },
  counts: {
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
  home: {
    title: "Foyer",
    invite: "Inviter quelqu’un",
    you: "Vous",
    reads: "Lit {{title}}",
    readsNothing: "Ne lit rien en ce moment",
    youRead: "Vous lisez {{title}}",
    youReadNothing: "Vous ne lisez rien en ce moment",
  },
  wishes: "Toutes les listes de souhaits",
  noWishes: "Personne n’a de livre sur sa liste d’envies.",
  nothing: "N’ont rien à vous en ce moment",
  returned: {
    everything: "Tout ce qui est revenu",
  },
  person: {
    lend: "Prêter un livre à {{name}}",
    delete: "Supprimer {{name}}",
    exists: "Il y a déjà quelqu’un qui s’appelle {{name}}",
    renamePress: "Renommer {{name}}",
    nameEmpty: "Un nom ne peut pas être vide.",
  },
  member: {
    finished: "Derniers terminés",
    year: "Tout ce que {{name}} a lu en {{year}}",
    yearYou: "Tout ce que vous avez lu en {{year}}",
  },
  wishlist: {
    title: "Votre liste de souhaits",
    add: "Ajouter un souhait",
  },
  history: "Déjà prêté",
} satisfies Translation<"people">;
