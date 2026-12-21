import type { Translation } from "../types.ts";

export default {
  appName: "Hootshelf",
  documentTitle: "{{page}} · {{appName}}",
  nav: {
    main: "Hauptnavigation",
    library: "Bibliothek",
    reading: "Lesen",
    household: "Haushalt",
    statistics: "Statistik",
    loans: "Ausleihen",
    locations: "Orte",
    addBook: "Buch hinzufügen",
  },
  account: {
    menu: "Konto: {{name}}",
    language: "Sprache",
    appearance: "Darstellung",
    appearanceAuto: "Automatisch",
    appearanceLight: "Hell",
    appearanceDark: "Dunkel",
    users: "Benutzer",
    signOut: "Abmelden",
  },
  pages: {
    empty: "Hier ist noch nichts.",
  },
  form: {
    name: "Name",
    email: "E-Mail",
    password: "Passwort",
    passwordHint: "Mindestens 8 Zeichen",
    cancel: "Abbrechen",
    save: "Speichern",
  },
  duration: {
    hoursMinutes: "{{hours}} Std. {{minutes}} Min.",
    minutes: "{{minutes}} Min.",
  },
  time: {
    hours: "Stunden",
    minutes: "Minuten",
    seconds: "Sekunden",
    hoursUnit: "Std.",
    minutesUnit: "Min.",
    secondsUnit: "Sek.",
  },
  toast: {
    label: "Mitteilung",
    region: "Mitteilungen ({hotkey})",
    close: "Schließen",
  },
  errors: {
    generic: "Etwas ist schiefgelaufen. Bitte versuche es noch einmal.",
    network: "Der Server ist nicht erreichbar.",
    dayInFuture: "Ein Tag darf nicht in der Zukunft liegen.",
    retry: "Erneut versuchen",
    pageTitle: "Etwas ist schiefgelaufen",
    notFoundTitle: "Seite nicht gefunden",
    notFoundText: "Die gesuchte Seite gibt es nicht.",
    backToLibrary: "Zurück zur Bibliothek",
  },
} satisfies Translation<"common">;
