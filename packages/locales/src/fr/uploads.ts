import type { Translation } from "../types.ts";

export default {
  progress: "{{percent}} % envoyés",
  file: "Fichier {{number}} sur {{count}}",
  cancel: "Annuler",
  continuing: "Reprise d’un envoi précédent.",
  openBook: "Ouvrir ce livre",
  incomplete: "L’envoi est incomplet.",
  beyondEnd:
    "Le livre audio est plus court que le temps d’écoute déjà enregistré. Supprimez ou corrigez d’abord cette progression.",
  waiting: "En attente d’envoi",
  cancelled: "Envoi annulé",
  again: "Envoyer à nouveau",
  retry: "Réessayer",
  ready: "{{name}} est arrivé",
  whichBook: "De quel livre s’agit-il\u00a0?",
  openIt: "L’ouvrir",
  replace: {
    ebook: "Remplacer le fichier {{format}} de {{title}}\u00a0?",
    audiobook: "Remplacer le livre audio de {{title}}\u00a0?",
    keep: "Garder l’ancien",
  },
  hasOne: {
    ebook: "{{title}} a désormais un fichier {{format}}.",
    audiobook: "{{title}} a désormais un livre audio.",
  },
  done: {
    ebook: "{{title}} a son livre numérique",
    audiobook: "{{title}} a son livre audio",
  },
  ebook: {
    stopped:
      "L’envoi s’est interrompu. Choisissez à nouveau le même fichier pour continuer.",
    unsupported: "Seuls les fichiers EPUB et PDF peuvent être ajoutés.",
    unreadable: "Ce fichier n’a pas pu être lu. Il est peut-être endommagé.",
    tooLarge: "Ce fichier est trop volumineux.",
    duplicate: "Ce fichier est déjà dans la bibliothèque.",
  },
  audiobook: {
    stopped:
      "L’envoi s’est interrompu. Choisissez à nouveau les mêmes fichiers pour continuer.",
    unsupported: "Seuls les fichiers MP3, M4A et M4B peuvent être ajoutés.",
    unreadable: "Un fichier n’a pas pu être lu. Il est peut-être endommagé.",
    tooLarge: "Un fichier est trop volumineux.",
    duplicate: "Ce livre audio est déjà dans la bibliothèque.",
  },
} satisfies Translation<"uploads">;
