import type { Translation } from "../types.ts";

export default {
  title: "Benutzer",
  add: "Benutzer hinzufügen",
  addTitle: "Benutzer hinzufügen",
  addSubmit: "Hinzufügen",
  emailTaken: "Es gibt bereits einen Benutzer mit dieser E-Mail-Adresse.",
  roles: { admin: "Admin", member: "Mitglied" },
  added: "Hinzugefügt am {{date}}",
  resetPassword: "Passwort zurücksetzen",
  resetTitle: "Neues Passwort für {{name}}",
  resetDone: "Das Passwort von {{name}} wurde geändert.",
  newPassword: "Neues Passwort",
  showPassword: "Passwort anzeigen",
  generate: "Erzeugen",
  copyPassword: "Passwort kopieren",
  passwordCopied: "Passwort kopiert",
  passwordCopyFailed:
    "Das Passwort konnte nicht kopiert werden. Es steht im Feld, kopiere es selbst.",
  detailsTitle: "Anmeldedaten für {{name}}",
  detailsIntro:
    "Gib sie weiter. Das Passwort wird nur jetzt angezeigt und nirgends gespeichert.",
  detailsAddress: "Adresse",
  detailsEmail: "E-Mail",
  detailsPassword: "Passwort",
  detailsCopy: "Kopieren",
  detailsShare: "Teilen",
  detailsCopied: "Anmeldedaten kopiert",
  detailsCopyFailed:
    "Die Anmeldedaten konnten nicht kopiert werden. Der Text ist markiert, kopiere ihn selbst.",
  detailsMessageLabel: "Text zum Weitergeben",
  detailsMessage:
    "Dein Hootshelf-Konto: {{address}} · {{email}} · Passwort {{password}}. Das Passwort kannst du unter Konto ändern.",
  revokeKeys: "Auch App-Passwörter und API-Schlüssel widerrufen",
  revokeKeysHint:
    "Sonst behalten die E-Reader, Skripte und Assistenten dieser Person ihren Zugriff.",
  resetSignsOut: "{{name}} wird auf allen Geräten abgemeldet.",
  makeAdmin: "Zum Admin machen",
  makeAdminTitle: "{{name}} zum Admin machen?",
  makeAdminText:
    "{{name}} kann dann Benutzer verwalten: sie hinzufügen, ihre Passwörter zurücksetzen, ihre Rollen ändern und sie entfernen.",
  removeAdmin: "Admin-Rolle entziehen",
  removeAdminTitle: "{{name}} die Admin-Rolle entziehen?",
  removeAdminText:
    "{{name}} bleibt Mitglied und kann keine Benutzer mehr verwalten.",
  lastAdmin: "Der letzte Admin muss Admin bleiben.",
  remove: "Entfernen",
  removeTitle: "{{name}} entfernen?",
  removeText:
    "{{name}} kann sich dann nicht mehr anmelden, und der Leseverlauf wird gelöscht. Die hinzugefügten Bücher und Exemplare bleiben in der Bibliothek. Das lässt sich nicht rückgängig machen.",
  removeSubmit: "Benutzer entfernen",
  wishlistLinks: {
    title: "Links zu Wunschlisten",
    label: "Personen ohne Konto dürfen Wunschlisten öffnen",
    hint: "Dafür muss der Server von außerhalb eures Zuhauses erreichbar sein.",
    demo: "In der Demo können die Einstellungen zum Teilen nicht geändert werden.",
    offTitle: "Links zu Wunschlisten ausschalten?",
    offText:
      "Bereits verschickte Links funktionieren erst wieder, wenn das eingeschaltet ist. Bis dahin bietet „Wunschliste teilen“ die Liste als Text an.",
    offAction: "Ausschalten",
  },
  defaultLanguage: {
    title: "Sprache für neue Benutzer",
    intro:
      "Alle, die du hinzufügst, beginnen damit und können sie unter „Einstellungen“, „Konto“ ändern. Wer schon ein Konto hat, behält seine Sprache.",
    demo: "Das lässt sich in der Demo nicht ändern.",
  },
  loadMore: "Mehr laden",
  menu: "Mehr für {{name}}",
  done: "Fertig",
} satisfies Translation<"users">;
