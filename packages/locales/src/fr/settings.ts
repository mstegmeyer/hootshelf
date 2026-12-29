import type { Translation } from "../types.ts";

export default {
  title: "Paramètres",
  groups: {
    you: "Vous",
    household: "Foyer",
    about: "À propos de Hootshelf",
  },
  pages: {
    account: {
      title: "Compte",
      description: "Nom, langue et mot de passe",
    },
    apps: {
      title: "Applis et liseuses",
      description: "Application mobile, KOReader, OPDS, assistants",
    },
    listening: {
      title: "Écoute",
      description: "Vitesse, boutons de saut et pauses",
    },
    importExport: {
      title: "Import et export",
      description: "Historique de lecture, fichiers CSV",
    },
    users: {
      title: "Utilisateurs",
      description: "Qui peut se connecter, liens vers les listes d’envies",
    },
    genres: {
      title: "Genres",
      description: "Ajouter, renommer ou supprimer",
    },
    catalogues: {
      title: "Catalogues de livres",
      description: "D’où viennent les données des livres",
    },
    files: {
      title: "Fichiers et dossiers",
      description: "Noms des livres enregistrés",
    },
    openSource: {
      title: "Logiciels open source",
      description: "Ce qui compose Hootshelf",
    },
  },
} satisfies Translation<"settings">;
