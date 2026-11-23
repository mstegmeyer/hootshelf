import type { Translation } from "../types.ts";

export default {
  title: "Konto",
  subtitle: "Dein Name und dein Passwort",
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
