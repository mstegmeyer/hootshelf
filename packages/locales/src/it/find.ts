import type { Translation } from "../types.ts";

export default {
  title: "Trova o aggiungi",
  scan: "Scansiona",
  scanStack: "Scansiona una pila",
  scanHint: "Inquadra un codice a barre dopo l’altro",
  otherWays: "Altri modi",
  addFile: "Aggiungi un file di e-book o audiolibro",
  byHandRow: "Inserisci un libro a mano",
  lately: "Visti di recente",
  yours: "Nella tua biblioteca",
  all_one: "Mostra il {{count}} libro",
  all_other: "Tutti i {{count}} libri",
  addHeading: "Aggiungi alla tua biblioteca",
  add: "Aggiungi",
  addBook: "Aggiungi {{title}}",
  searching: "Ricerca nei cataloghi…",
  nothing: "Nessun «{{q}}»",
  nothingHint:
    "Prova con una parte del titolo, l’autore o il numero sotto il codice a barre.",
  enterByHand: "Inseriscilo a mano",
  offline:
    "Il tuo server non è raggiungibile. I libri che non hai ancora si potranno cercare quando torna.",
  keep: "Conserva per dopo",
  listed: "Questo ISBN è nell’elenco delle scansioni da aggiungere.",
  mine_one: "{{count}} libro nella tua biblioteca",
  mine_other: "{{count}} libri nella tua biblioteca",
  toAdd_one: "{{count}} da aggiungere",
  toAdd_other: "{{count}} da aggiungere",
  removeText: "Rimuovi la ricerca «{{q}}»",
  where: {
    reading: "In lettura",
    onPhone: "Su questo telefono",
    ebook: "E-book",
    audiobook: "Audiolibro",
  },
} satisfies Translation<"find">;
