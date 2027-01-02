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
  has: {
    since: "A <1>{{title}}</1> depuis le {{date}}",
    sinceToday: "A <1>{{title}}</1> depuis aujourd’hui",
    due: "A <1>{{title}}</1> depuis le {{date}}, retour prévu le {{due}}",
    dueSinceToday:
      "A <1>{{title}}</1> depuis aujourd’hui, retour prévu le {{due}}",
    overdue_one:
      "A <1>{{title}}</1> depuis le {{date}}, <2>en retard : retour prévu le {{due}}, il y a {{count}} jour</2>",
    overdue_other:
      "A <1>{{title}}</1> depuis le {{date}}, <2>en retard : retour prévu le {{due}}, il y a {{count}} jours</2>",
  },
  lentUs: {
    since: "Vous a prêté <1>{{title}}</1> le {{date}}",
    sinceToday: "Vous a prêté <1>{{title}}</1> aujourd’hui",
    due: "Vous a prêté <1>{{title}}</1>, à rendre le {{due}} au plus tard",
    overdue_one:
      "Vous a prêté <1>{{title}}</1>, <2>en retard : à rendre le {{due}}, il y a {{count}} jour</2>",
    overdue_other:
      "Vous a prêté <1>{{title}}</1>, <2>en retard : à rendre le {{due}}, il y a {{count}} jours</2>",
  },
  itsPlace: "Sa place : {{place}}",
  home: {
    title: "À la maison",
    invite: "Inviter quelqu’un",
    you: "Vous",
    reads: "Lit {{title}}",
    readsNothing: "Ne lit rien en ce moment",
    youRead: "Vous lisez {{title}}",
    youReadNothing: "Vous ne lisez rien en ce moment",
  },
  wishes: "Les envies de chacun",
  noWishes: "Personne n’a de livre sur sa liste d’envies.",
  nothing: "N’ont rien à vous en ce moment",
  returned: {
    everything: "Tout ce qui est revenu",
  },
  person: {
    lend: "Prêter un livre à {{name}}",
    delete: "Supprimer {{name}}",
    exists: "Il y a déjà quelqu’un qui s’appelle {{name}}",
    renamePress: "{{name}}, renommer",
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
