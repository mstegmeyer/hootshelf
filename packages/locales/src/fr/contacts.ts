import type { Translation } from "../types.ts";

export default {
  title: "Personnes",
  explain:
    "Les personnes à qui vous prêtez ou empruntez des livres sont de simples noms. Elles n’ont pas besoin de compte.",
  none: "Personne pour l’instant.",
  has: "Livres prêtés : {{count}}",
  lentYou: "empruntés : {{count}}",
  onlyLentYou: "Livres empruntés : {{count}}",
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
  exists: "Une personne porte déjà ce nom.",
  picker: {
    label: "Personne",
    newPerson: "Nouvelle personne",
    newName: "Nom de la nouvelle personne",
  },
} satisfies Translation<"contacts">;
