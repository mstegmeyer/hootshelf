import type { Translation } from "../types.ts";

export default {
  title: "Impostazioni",
  groups: {
    you: "Tu",
    household: "Casa",
  },
  pages: {
    account: {
      title: "Account",
      description: "Nome, lingua e password",
    },
    apps: {
      title: "App ed e-reader",
      description: "App mobile, KOReader, OPDS",
    },
    importExport: {
      title: "Importa ed esporta",
      description: "Cronologia di lettura, file CSV",
    },
    users: {
      title: "Utenti",
      description: "Chi può accedere",
    },
    sharing: {
      title: "Condivisione",
      description: "Link alle liste dei desideri",
    },
    genres: {
      title: "Generi",
      description: "Aggiungi, rinomina o elimina",
    },
    catalogues: {
      title: "Cataloghi di libri",
      description: "Da dove arrivano i dati dei libri",
    },
    importEbooks: {
      title: "Importa e-book",
      description: "Dalla cartella di importazione del server",
    },
  },
  sharing: {
    subtitle: "Cosa può aprire chi non ha un account",
    demoNotice:
      "Nella demo non è possibile modificare le impostazioni di condivisione.",
    wishlists: "Link alle liste dei desideri",
    wishlistsLabel:
      "Consenti a chi non ha un account di aprire le liste dei desideri",
    wishlistsNote:
      "Ogni persona di casa può così inviare un link alla propria lista dei desideri. Il server deve essere raggiungibile da fuori casa.",
    wishlistsOff:
      "Finché l’opzione è disattivata, i link già inviati non funzionano e “Condividi lista” propone la lista come testo. Quando la riattivi, gli stessi link funzionano di nuovo. In casa le liste dei desideri sono sempre visibili.",
  },
} satisfies Translation<"settings">;
