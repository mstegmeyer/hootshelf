import type { Translation } from "../types.ts";

export default {
  title: "Scansiona libri",
  close: "Chiudi lo scanner",
  torch: "Torcia",
  hint: "Inquadra il codice a barre sul retro della copertina",
  notIsbn: "Questo codice a barre non è un ISBN.",
  prompt: "Scansiona il codice a barre di un libro per aggiungerlo.",
  invalid: "Questo codice a barre non è un ISBN valido.",
  enterByHand: "Inserisci a mano",
  foundOn: "trovato in: {{sources}}",
  addNext: "Aggiungi e scansiona ancora",
  notThis: "Non è questo libro",
  withoutScanning: "Aggiungi senza scansione",
  withoutScanningHint: "Cerca per titolo, inserisci a mano o carica un e-book",
  added_one: "{{count}} libro aggiunto in questa sessione",
  added_other: "{{count}} libri aggiunti in questa sessione",
  done: "Fine",
  denied:
    "Hootshelf non può usare la fotocamera. Per scansionare, consenti a Hootshelf l’accesso alla fotocamera nell’app Impostazioni di iOS.",
  deniedAndroid:
    "Hootshelf non può usare la fotocamera. Per scansionare, consenti a Hootshelf l’accesso alla fotocamera.",
  allowCamera: "Consenti fotocamera",
  unavailable: "Questo dispositivo non ha una fotocamera per scansionare.",
  openSettings: "Apri Impostazioni",
  offline: {
    isbn: "ISBN {{isbn}}",
    unknown:
      "Su questo dispositivo non ci sono dati per questo libro. Scegli dove metterlo: resterà nella lista “Da aggiungere” finché il server non sarà raggiungibile.",
    keep: "Tieni per dopo e scansiona ancora",
    kept: "L’ISBN {{isbn}} è nella lista “Da aggiungere”.",
  },
  toAdd: {
    title: "Da aggiungere",
    count_one: "{{count}} libro scansionato offline",
    count_other: "{{count}} libri scansionati offline",
    waiting_one: "{{count}} libro scansionato offline è da aggiungere.",
    waiting_other: "{{count}} libri scansionati offline sono da aggiungere.",
    show: "Mostra",
    intro:
      "Questi libri sono stati scansionati mentre il server non era raggiungibile. Conferma ciascuno in base ai dati dei cataloghi, oppure scartalo.",
    empty: "Non resta nulla. Tutti i libri sono stati aggiunti o scartati.",
    confirm: "Conferma",
    discard: "Scarta",
    scannedToday: "Scansionato oggi, {{time}}",
    scannedOn: "Scansionato: {{date}}",
    borrowedFrom: "Preso in prestito da {{name}} ({{date}})",
  },
} satisfies Translation<"scan">;
