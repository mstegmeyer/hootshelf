import type { Translation } from "../types.ts";

export default {
  title: "Impostazioni",
  groups: {
    you: "Tu",
    household: "Casa",
    about: "Informazioni su Hootshelf",
  },
  pages: {
    account: {
      title: "Account",
      description: "Nome, lingua e password",
    },
    apps: {
      title: "App ed e-reader",
      description: "App mobile, KOReader, OPDS, assistenti",
    },
    listening: {
      title: "Ascolto",
      description: "Velocità, tasti di salto e pause",
    },
    importExport: {
      title: "Importa ed esporta",
      description: "Cronologia di lettura, file CSV",
    },
    users: {
      title: "Utenti",
      description: "Chi può accedere, link alle liste dei desideri",
    },
    genres: {
      title: "Generi",
      description: "Aggiungi, rinomina o elimina",
    },
    catalogues: {
      title: "Cataloghi di libri",
      description: "Da dove arrivano i dati dei libri",
    },
    files: {
      title: "File e cartelle",
      description: "Nomi dei libri salvati",
    },
    openSource: {
      title: "Software open source",
      description: "Di cosa è fatto Hootshelf",
    },
  },
} satisfies Translation<"settings">;
