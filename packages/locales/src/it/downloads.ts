import type { Translation } from "../types.ts";

export default {
  download: "Scarica",
  remove: "Rimuovi da questo dispositivo",
  share: "Condividi…",
  openWith: "Apri con…",
  fileMenu: "Altre azioni per il file {{format}}",
  downloaded: "Scaricato",
  notDownloaded: "Non su questo dispositivo",
  downloadLabel: "Scarica il file {{format}}",
  notification: "Download di “{{title}}”",
  notificationUntitled: "Download di un libro",
  progress: "Download… {{percent}}%",
  title: "Download",
  intro:
    "Gli e-book e gli audiolibri salvati su questo dispositivo, da leggere o ascoltare senza connessione. Il file di ogni libro che stai leggendo viene scaricato da solo.",
  mobileData: "Scarica con i dati mobili",
  mobileDataHint:
    "Altrimenti i libri che stai leggendo vengono scaricati solo con il Wi‑Fi. I download che avvii tu usano qualsiasi connessione, e così l’ascolto di un audiolibro che non è su questo dispositivo.",
  files: "Su questo dispositivo",
  empty: "Nessun e-book o audiolibro scaricato su questo dispositivo.",
  total: "{{size}} in tutto",
  removeOne: "Rimuovi",
  removeOneLabel: "Rimuovi il download di {{title}}",
  removeAll: "Rimuovi tutti",
  removeAllTitle: "Rimuovere tutti i download?",
  removeAllText:
    "I file verranno eliminati da questo dispositivo ma restano nella biblioteca. I libri che stai leggendo non verranno riscaricati da soli.",
  removeAllSubmit: "Rimuovi download",
} satisfies Translation<"downloads">;
