import type { Translation } from "../types.ts";

export default {
  download: "Herunterladen",
  remove: "Von diesem Gerät entfernen",
  share: "Teilen …",
  openWith: "Öffnen mit …",
  fileMenu: "Mehr für die {{format}}-Datei",
  downloaded: "Heruntergeladen",
  notDownloaded: "Nicht auf diesem Gerät",
  downloadLabel: "{{format}}-Datei herunterladen",
  notification: "„{{title}}“ wird geladen",
  notificationUntitled: "Ein Buch wird geladen",
  progress: "Wird geladen … {{percent}} %",
  title: "Downloads",
  intro:
    "E-Books und Hörbücher auf diesem Gerät, zum Lesen oder Hören ohne Verbindung. Die Datei jedes Buchs, das du gerade liest, wird von selbst geladen.",
  mobileData: "Über Mobilfunk laden",
  mobileDataHint:
    "Sonst werden Bücher, die du liest, nur im WLAN geladen. Downloads, die du selbst startest, nutzen jede Verbindung, ebenso das Hören eines Hörbuchs, das nicht auf diesem Gerät ist.",
  files: "Auf diesem Gerät",
  empty: "Auf diesem Gerät sind keine E-Books oder Hörbücher geladen.",
  total: "Insgesamt {{size}}",
  removeOne: "Entfernen",
  removeOneLabel: "Download von {{title}} entfernen",
  removeAll: "Alle entfernen",
  removeAllTitle: "Alle Downloads entfernen?",
  removeAllText:
    "Die Dateien werden von diesem Gerät gelöscht und bleiben in der Bibliothek. Bücher, die du liest, werden nicht von selbst neu geladen.",
  removeAllSubmit: "Downloads entfernen",
} satisfies Translation<"downloads">;
