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
  mobileData: "Scarica con i dati mobili",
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
