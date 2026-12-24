import type { Translation } from "../types.ts";

export default {
  title: "Instellingen",
  groups: {
    you: "Jij",
    household: "Huishouden",
  },
  pages: {
    account: {
      title: "Account",
      description: "Naam, taal en wachtwoord",
    },
    apps: {
      title: "Apps en e-readers",
      description: "Mobiele app, KOReader, OPDS",
    },
    importExport: {
      title: "Import en export",
      description: "Leesgeschiedenis, csv-bestanden",
    },
    users: {
      title: "Gebruikers",
      description: "Wie er kan inloggen",
    },
    sharing: {
      title: "Delen",
      description: "Links naar verlanglijsten",
    },
    genres: {
      title: "Genres",
      description: "Toevoegen, hernoemen of verwijderen",
    },
    catalogues: {
      title: "Boekencatalogi",
      description: "Waar de boekgegevens vandaan komen",
    },
    importEbooks: {
      title: "E-books importeren",
      description: "Uit de importmap van de server",
    },
  },
  sharing: {
    subtitle: "Wat mensen zonder account kunnen openen",
    demoNotice: "In de demo kun je de instellingen voor delen niet wijzigen.",
    wishlists: "Links naar verlanglijsten",
    wishlistsLabel: "Mensen zonder account mogen verlanglijsten openen",
    wishlistsNote:
      "Iedereen in het huishouden kan dan een link naar de eigen verlanglijst versturen. Daarvoor moet de server van buiten jullie huis bereikbaar zijn.",
    wishlistsOff:
      "Zolang dit uitstaat, werken eerder verstuurde links niet en biedt “Verlanglijst delen” de lijst als tekst aan. Zet je het weer aan, dan werken dezelfde links weer. Binnen het huishouden zijn verlanglijsten altijd zichtbaar.",
  },
} satisfies Translation<"settings">;
