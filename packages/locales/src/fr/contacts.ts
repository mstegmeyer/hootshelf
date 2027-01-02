import type { Translation } from "../types.ts";

export default {
  title: "Personnes",
  explain:
    "Les personnes à qui vous prêtez ou empruntez des livres sont de simples noms. Elles n’ont pas besoin de compte.",
  none: "Personne pour l’instant.",
  has: "A {{count}} de vos livres",
  add: "Ajouter une personne",
  addSubmit: "Ajouter",
  name: "Nom",
  menu: "Options pour {{name}}",
  rename: "Renommer",
  renameTitle: "Renommer {{name}}",
  save: "Enregistrer",
  delete: "Supprimer",
  hasLoans: "Il y a encore des prêts avec cette personne, en cours ou rendus.",
  deleted: "Vous avez supprimé {{name}}",
  exists: "Une personne porte déjà ce nom.",
  picker: {
    find: "Chercher ou ajouter une personne",
    someoneElse: "Quelqu’un d’autre…",
    label: "Personne",
  },
} satisfies Translation<"contacts">;
