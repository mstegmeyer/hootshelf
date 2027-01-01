import type { Translation } from "../types.ts";

export default {
  title: "Vous",
  open: "{{name}}, paramètres et serveur",
  tabs: {
    you: "Vous",
    listening: "Écoute",
    phone: "Ce téléphone",
    household: "Foyer",
    genres: "Genres",
    about: "À propos",
  },
  saved: "Enregistré",
  nameEmpty: "Saisissez un nom.",
  nameNotSaved: "Votre nom n’a pas été enregistré. {{reason}}",
  passwordHint: "Le changer vous déconnecte ailleurs",
  followsPhone:
    "La langue et le thème clair ou sombre suivent votre téléphone.",
  listening: {
    skipBack: "Saut en arrière, en secondes",
    skipForward: "Saut en avant, en secondes",
    tenHours: "Un livre de 10 heures dure {{time}}",
  },
  phone: {
    synced: "Tout est sur votre serveur",
    checkedNow: "Vérifié à l’instant",
    checkedToday: "Vérifié aujourd’hui à {{time}}",
    checkedOn: "Vérifié le {{date}}",
    checkFailed: "La vérification n’a pas abouti",
    check: "Vérifier",
    checked: "Tout est là",
    unreachable: "Votre serveur est injoignable",
    waiting_one: "{{count}} modification attend sur ce téléphone",
    waiting_other: "{{count}} modifications attendent sur ce téléphone",
    nothingWaiting: "Rien n’est en attente",
    loans: "Me rappeler les prêts",
    loansHint: "Le jour où un livre doit être rendu",
    mobileData: "Télécharger avec les données mobiles",
    mobileDataHint: "Sinon, les livres que vous lisez attendent le Wi‑Fi",
    kept: "Gardés pour la route",
    keptNone: "Rien n’est gardé sur ce téléphone.",
    removed: "{{title}} : supprimé",
  },
  household: {
    add: "Ajouter quelqu’un",
    self: "{{name}} (vous)",
  },
  about: {
    versions: "Serveur {{server}}, application {{app}}",
    appVersion: "Application {{app}}",
    copy: "Copier",
    copied: "Copié",
    address: "Changer l’adresse",
    addressHint: "Si votre serveur a déménagé",
    openSource: "Logiciels open source",
    inBrowser:
      "Les liseuses, les assistants, les catalogues et les dossiers se configurent dans le navigateur, sous « Paramètres ».",
  },
  privacyPolicy: {
    title: "Politique de confidentialité",
    url: "https://hootshelf.com/privacy/",
  },
} satisfies Translation<"you">;
