import type { Translation } from "../types.ts";

export default {
  title: "Ajouter le livre partagé",
  checkingLink: "Vérification du lien…",
  isbnNotFound: "Aucun catalogue ne connaît l’ISBN {{isbn}}.",
  backToResults: "Retour aux résultats",
  searchInstead: "Rechercher par titre",
  nothingUsable: "Le contenu partagé ne semble contenir ni livre ni lien.",
  offlineNoIsbn:
    "Ce lien ne contient pas d’ISBN. Connectez-vous au serveur pour rechercher le livre, ou partagez à nouveau le lien une fois de retour en ligne.",
  offlineKeep: "Garder pour plus tard",
  openAdd: "Ajouter un livre",
} satisfies Translation<"share">;
