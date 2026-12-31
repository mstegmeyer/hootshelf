import type { Translation } from "../types.ts";

export default {
  title: "Personnes",
  explain:
    "Les personnes à qui vous prêtez ou empruntez des livres sont de simples noms. Elles n’ont pas besoin de compte.",
  none: "Personne pour l’instant.",
  has: "A {{count}} de vos livres",
  lentYou: "vous avez {{count}} de ses livres",
  onlyLentYou: "Vous avez {{count}} de ses livres",
  noLoans: "Aucun prêt en cours",
  add: "Ajouter une personne",
  addSubmit: "Ajouter",
  name: "Nom",
  menu: "Options pour {{name}}",
  rename: "Renommer",
  renameTitle: "Renommer {{name}}",
  save: "Enregistrer",
  delete: "Supprimer",
  deleteTitle: "Supprimer {{name}} ?",
  deleteText:
    "Seules les personnes sans aucun prêt, en cours ou rendu, peuvent être supprimées.",
  inUse:
    "{{name}} figure encore dans des prêts. La suppression est impossible.",
  hasLoans: "Il y a encore des prêts avec cette personne, en cours ou rendus.",
  deleted: "Vous avez supprimé {{name}}",
  exists: "Une personne porte déjà ce nom.",
  picker: {
    find: "Chercher ou ajouter une personne",
    someoneElse: "Quelqu’un d’autre…",
    add: "Nouvelle personne « {{name}} »",
    recent: "Derniers prêts",
    everyone: "Tout le monde",
    label: "Personne",
    newPerson: "Nouvelle personne",
  },
} satisfies Translation<"contacts">;
