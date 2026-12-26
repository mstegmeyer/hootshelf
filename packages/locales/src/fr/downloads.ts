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
  intro:
    "Les e-books et livres audio conservés sur cet appareil, à lire ou à écouter sans connexion. Le fichier de chaque livre en cours de lecture se télécharge automatiquement.",
  mobileData: "Utiliser les données mobiles",
  mobileDataHint:
    "Sinon, les livres en cours de lecture ne se téléchargent qu’en Wi‑Fi. Les téléchargements que vous lancez vous-même utilisent n’importe quelle connexion, tout comme l’écoute d’un livre audio qui n’est pas sur cet appareil.",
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
