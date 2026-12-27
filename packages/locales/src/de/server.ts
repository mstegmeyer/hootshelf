import type { Translation } from "../types.ts";

export default {
  title: "Server",
  accountAndServer: "Konto und Server",
  intro:
    "Aktualisiere die Adresse, wenn dein Server auf einen anderen Host oder Port umgezogen ist. Um einen anderen Server zu nutzen, melde dich ab.",
  saved: "Die Serveradresse wurde geändert.",
  expired: "Deine Sitzung ist abgelaufen. Melde dich erneut an.",
  differentServer: "Diese Adresse gehört zu einem anderen Server oder Konto.",
  needsSetup:
    "Diese Adresse gehört nicht zu deinem aktuellen Server, oder deine Sitzung ist abgelaufen. Melde dich ab, um dich mit einem anderen Server zu verbinden.",
  lastRefreshed: "Zuletzt aktualisiert",
  serverVersion: "Version des Servers",
  appVersion: "Version der App",
} satisfies Translation<"server">;
