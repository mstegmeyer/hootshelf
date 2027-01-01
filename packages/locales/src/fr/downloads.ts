import type { Translation } from "../types.ts";

export default {
  download: "Télécharger",
  remove: "Supprimer de cet appareil",
  share: "Partager…",
  openWith: "Ouvrir avec…",
  fileMenu: "Options pour le fichier {{format}}",
  downloaded: "Téléchargé",
  notDownloaded: "Pas sur cet appareil",
  downloadLabel: "Télécharger le fichier {{format}}",
  notification: "Téléchargement de « {{title}} »",
  notificationUntitled: "Téléchargement d’un livre",
  progress: "Téléchargement… {{percent}} %",
  title: "Téléchargements",
  mobileData: "Utiliser les données mobiles",
  files: "Sur cet appareil",
  empty: "Aucun e-book ni livre audio n’est téléchargé sur cet appareil.",
  total: "{{size}} au total",
  removeOne: "Supprimer",
  removeOneLabel: "Supprimer le téléchargement : {{title}}",
  removeAll: "Tout supprimer",
  removeAllTitle: "Supprimer tous les téléchargements ?",
  removeAllText:
    "Les fichiers seront supprimés de cet appareil, mais restent dans la bibliothèque. Les livres en cours de lecture ne seront pas retéléchargés automatiquement.",
  removeAllSubmit: "Tout supprimer",
} satisfies Translation<"downloads">;
