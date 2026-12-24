import type { Translation } from "../types.ts";

export default {
  title: "Aggiungi libro condiviso",
  checkingLink: "Controllo del link…",
  isbnNotFound: "Nessun catalogo conosce l’ISBN {{isbn}}.",
  backToResults: "Torna ai risultati",
  searchInstead: "Cerca per titolo",
  nothingUsable:
    "Nel contenuto condiviso non c’è nulla che sembri un libro o un link.",
  offlineNoIsbn:
    "Questo link non contiene un ISBN. Connettiti al server per cercarlo, oppure condividilo di nuovo quando torni online.",
  offlineKeep: "Tieni per dopo",
  openAdd: "Aggiungi un libro",
} satisfies Translation<"share">;
