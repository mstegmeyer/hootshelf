import type { Translation } from "../types.ts";

export default {
  title: "Premiers pas",
  intro:
    "Quelques étapes suffisent pour que la bibliothèque serve à tout le foyer.",
  hide: "Masquer",
  done: "Fait",
  steps: {
    people: {
      title: "Ajoutez les personnes avec qui vous vivez",
      text: "Chaque personne a son propre accès, sa liste de lecture et ses statistiques.",
    },
    places: {
      title: "Créez vos pièces et vos étagères",
      text: "Pour que tout le monde sache où se trouve un livre.",
    },
    books: {
      title: "Ajoutez vos premiers livres",
      text: "Saisissez un ISBN ou cherchez par titre.",
    },
    phone: {
      title: "Installez l’application mobile pour scanner les codes-barres",
      text: "Le moyen le plus rapide d’ajouter toute une étagère.",
    },
  },
} satisfies Translation<"onboarding">;
