import type { Translation } from "../types.ts";

export default {
  title: "Serveur",
  accountAndServer: "Compte et serveur",
  intro:
    "Modifiez l’adresse si votre serveur a changé d’hôte ou de port. Pour utiliser un autre serveur, déconnectez-vous.",
  saved: "L’adresse du serveur a été modifiée.",
  expired: "Votre session a expiré. Reconnectez-vous.",
  differentServer: "Cette adresse appartient à un autre serveur ou compte.",
  needsSetup:
    "Cette adresse ne correspond pas à votre serveur actuel, ou votre session a expiré. Déconnectez-vous pour utiliser un autre serveur.",
  lastRefreshed: "Dernière actualisation",
  serverVersion: "Version du serveur",
  appVersion: "Version de l’application",
} satisfies Translation<"server">;
