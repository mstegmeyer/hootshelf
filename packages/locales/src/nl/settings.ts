import type { Translation } from "../types.ts";

export default {
  title: "Instellingen",
  groups: {
    you: "Jij",
    household: "Huishouden",
    about: "Over Hootshelf",
  },
  pages: {
    account: {
      title: "Account",
      description: "Naam, taal en wachtwoord",
    },
    apps: {
      title: "Apps en e-readers",
      description: "Mobiele app, KOReader, OPDS, assistenten",
    },
    listening: {
      title: "Luisteren",
      description: "Snelheid, sprongknoppen en pauzes",
    },
    importExport: {
      title: "Import en export",
      description: "Leesgeschiedenis, csv-bestanden",
    },
    users: {
      title: "Gebruikers",
      description: "Wie er kan inloggen, links naar verlanglijsten",
    },
    genres: {
      title: "Genres",
      description: "Toevoegen, hernoemen of verwijderen",
    },
    catalogues: {
      title: "Boekencatalogi",
      description: "Waar de boekgegevens vandaan komen",
    },
    files: {
      title: "Bestanden & mappen",
      description: "Namen van opgeslagen boeken",
    },
    openSource: {
      title: "Opensourcesoftware",
      description: "Waar Hootshelf uit bestaat",
    },
  },
} satisfies Translation<"settings">;
