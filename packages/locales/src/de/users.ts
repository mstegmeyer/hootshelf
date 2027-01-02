import type { Translation } from "../types.ts";

export default {
  title: "Benutzer",
  add: "Benutzer hinzufügen",
  addTitle: "Benutzer hinzufügen",
  addSubmit: "Hinzufügen",
  emailTaken: "Es gibt bereits einen Benutzer mit dieser E-Mail-Adresse.",
  roles: {
    admin: "Admin",
    member: "Mitglied",
  },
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
  detailsCopied: "Anmeldedaten kopiert",
  detailsCopyFailed:
    "Die Anmeldedaten konnten nicht kopiert werden. Der Text ist markiert, kopiere ihn selbst.",
  detailsMessageLabel: "Text zum Weitergeben",
  detailsMessage:
    "Dein Hootshelf-Konto: {{address}} · {{email}} · Passwort {{password}}. Das Passwort kannst du in den Einstellungen ändern.",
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
  signIn: {
    title: "Wer sich anmelden kann",
    intro:
      "Freunde, denen du nur etwas leihst, brauchen kein Konto. Sie stehen unter „Personen“.",
  },
  addSomeone: "Jemanden hinzufügen",
  everyone: "Für alle zu Hause",
  wishlistLinks: {
    title: "Links zu Wunschlisten",
    hint: "Wer kein Konto hat, kann eine Wunschliste öffnen, die du verschickst, wenn der Server von außerhalb eures Zuhauses erreichbar ist. Bereits verschickte Links funktionieren nur, solange das eingeschaltet ist.",
    demo: "In der Demo können die Einstellungen zum Teilen nicht geändert werden.",
  },
  defaultLanguage: {
    title: "Sprache für neue Leute",
    intro: "Sie können sie später ändern.",
    demo: "Das lässt sich in der Demo nicht ändern.",
  },
  signsInNow: "{{name}} kann sich jetzt anmelden. Schick das an {{name}}:",
  shownOnce: "Das wird nur einmal angezeigt.",
  sent: "Ich habe es verschickt",
  choosePassword: "Passwort selbst wählen",
  addNamed: "{{name}} hinzufügen",
  emailInUse: "Diese E-Mail hat schon jemand.",
  removeAccount:
    "Das Konto von {{name}} wird gelöscht, mit Leseverlauf, Sternen, Notizen, Lesezeichen und Wunschliste.",
  removeStays: "Die Bücher in der Bibliothek, Orte und Ausleihen bleiben.",
  removeKeep: "{{name}} behalten",
  copyAll: "Alles kopieren",
  loadMore: "Mehr laden",
  menu: "Mehr für {{name}}",
  done: "Fertig",
} satisfies Translation<"users">;
