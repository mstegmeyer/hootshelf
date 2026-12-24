import type { Translation } from "../types.ts";

export default {
  title: "Paramètres",
  groups: {
    you: "Vous",
    household: "Foyer",
  },
  pages: {
    account: {
      title: "Compte",
      description: "Nom, langue et mot de passe",
    },
    apps: {
      title: "Applis et liseuses",
      description: "Application mobile, KOReader, OPDS",
    },
    importExport: {
      title: "Import et export",
      description: "Historique de lecture, fichiers CSV",
    },
    users: {
      title: "Utilisateurs",
      description: "Qui peut se connecter",
    },
    sharing: {
      title: "Partage",
      description: "Liens vers les listes d’envies",
    },
    genres: {
      title: "Genres",
      description: "Ajouter, renommer ou supprimer",
    },
    catalogues: {
      title: "Catalogues de livres",
      description: "D’où viennent les données des livres",
    },
    importEbooks: {
      title: "Importer des e-books",
      description: "Depuis le dossier d’import du serveur",
    },
  },
  sharing: {
    subtitle: "Ce que les personnes sans compte peuvent ouvrir",
    demoNotice:
      "Dans la démo, les réglages de partage ne peuvent pas être modifiés.",
    wishlists: "Liens vers les listes d’envies",
    wishlistsLabel:
      "Autoriser les personnes sans compte à ouvrir les listes d’envies",
    wishlistsNote:
      "Chaque membre du foyer peut alors envoyer un lien vers sa liste d’envies. Pour cela, le serveur doit être accessible depuis Internet.",
    wishlistsOff:
      "Tant que cette option est désactivée, les liens déjà envoyés ne fonctionnent plus et « Partager la liste d’envies » propose la liste sous forme de texte. Si vous la réactivez, les mêmes liens fonctionnent à nouveau. Au sein du foyer, les listes d’envies restent toujours visibles.",
  },
} satisfies Translation<"settings">;
