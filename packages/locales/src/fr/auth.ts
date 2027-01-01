import type { Translation } from "../types.ts";

export default {
  setup: {
    title: "Configurer votre bibliothèque",
    intro:
      "Créez le compte administrateur. Vous pourrez ensuite ajouter les membres du foyer.",
    submit: "Créer le compte",
    firstBook: "Bienvenue, {{name}}. Quel est votre premier livre ?",
    later: "Plus tard",
    openLibrary: "Ouvrir la bibliothèque",
  },
  login: {
    title: "Connexion",
    intro: "Connectez-vous à la bibliothèque de votre foyer.",
    submit: "Se connecter",
    invalid: "L’adresse e-mail ou le mot de passe est incorrect.",
    forgot:
      "Mot de passe oublié ? La personne qui gère cette bibliothèque peut le réinitialiser.",
  },
} satisfies Translation<"auth">;
