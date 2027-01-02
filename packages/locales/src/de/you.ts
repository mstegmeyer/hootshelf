import type { Translation } from "../types.ts";

export default {
  title: "Du",
  open: "{{name}}, Einstellungen und Server",
  tabs: {
    you: "Du",
    listening: "Hören",
    phone: "Dieses Handy",
    household: "Haushalt",
    genres: "Genres",
    about: "Info",
  },
  saved: "Gespeichert",
  nameEmpty: "Gib einen Namen ein.",
  nameNotSaved: "Dein Name wurde nicht gespeichert. {{reason}}",
  passwordHint: "Eine Änderung meldet dich überall sonst ab",
  followsPhone:
    "Sprache und helles oder dunkles Aussehen richten sich nach deinem Handy.",
  listening: {
    skipBack: "Zurückspringen, in Sekunden",
    skipForward: "Vorspringen, in Sekunden",
    tenHours: "Ein Buch von 10 Stunden dauert {{time}}",
  },
  phone: {
    synced: "Alles ist auf deinem Server",
    checkedNow: "Gerade eben geprüft",
    checkedToday: "Heute um {{time}} geprüft",
    checkedOn: "Zuletzt geprüft: {{date}}",
    checkFailed: "Das Prüfen hat nicht geklappt",
    check: "Prüfen",
    checked: "Alles da",
    unreachable: "Dein Server ist nicht erreichbar",
    waiting_one: "{{count}} Änderung wartet auf diesem Handy",
    waiting_other: "{{count}} Änderungen warten auf diesem Handy",
    nothingWaiting: "Nichts wartet",
    loans: "An Ausleihen erinnern",
    loansHint: "An dem Tag, an dem ein Buch fällig ist",
    mobileData: "Über Mobilfunk laden",
    mobileDataHint: "Sonst warten die Bücher, die du liest, auf WLAN",
    kept: "Für unterwegs",
    keptNone: "Auf diesem Handy liegt nichts.",
    removed: "{{title}} entfernt",
  },
  household: {
    add: "Jemanden hinzufügen",
    self: "{{name}} (du)",
  },
  about: {
    versions: "Server {{server}}, App {{app}}",
    appVersion: "App {{app}}",
    copy: "Kopieren",
    copied: "Kopiert",
    address: "Adresse ändern",
    addressHint: "Wenn dein Server umgezogen ist",
    openSource: "Open-Source-Software",
    inBrowser:
      "E-Reader, Assistenten, Kataloge und Ordner richtest du im Browser unter „Einstellungen“ ein.",
  },
  privacyPolicy: {
    title: "Datenschutzerklärung",
    url: "https://hootshelf.com/de/datenschutz/",
  },
} satisfies Translation<"you">;
