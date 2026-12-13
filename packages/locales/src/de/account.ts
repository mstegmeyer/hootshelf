import type { Translation } from "../types.ts";

export default {
  title: "Konto",
  subtitle: "Dein Name und dein Passwort",
  serverTitle: "Server",
  serverIntro:
    "Aktualisiere die Adresse, wenn dein Server auf einen anderen Host oder Port umgezogen ist. Um einen anderen Server zu nutzen, melde dich ab.",
  serverSaved: "Die Serveradresse wurde geändert.",
  differentServer:
    "Diese Adresse gehört nicht zu deinem aktuellen Server, oder deine Sitzung ist abgelaufen. Melde dich ab, um dich mit einem anderen Server zu verbinden.",
  nameTitle: "Name",
  nameSaved: "Dein Name wurde geändert.",
  passwordTitle: "Passwort",
  passwordIntro:
    "Wenn du dein Passwort änderst, wirst du auf deinen anderen Geräten abgemeldet.",
  currentPassword: "Aktuelles Passwort",
  newPassword: "Neues Passwort",
  wrongPassword: "Das aktuelle Passwort ist falsch.",
  passwordSaved: "Dein Passwort wurde geändert.",
} satisfies Translation<"account">;
