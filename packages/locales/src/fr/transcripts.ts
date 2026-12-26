import type { Translation } from "../types.ts";

export default {
  menu: "Transcription…",
  title: "Transcription",
  intro:
    "Avec une transcription, vous pouvez chercher une phrase dans ce livre audio et écouter à partir de là.",
  format:
    "Envoyez un fichier WebVTT (.vtt), tel que l’écrivent whisper.cpp et la plupart des outils : un pour tout le livre audio, ou un pour chacun de ses fichiers.",
  upload: "Envoyer une transcription",
  uploadAnother: "En envoyer une autre",
  added_one: "Ajoutée le {{date}} · {{formatted}} ligne",
  added_other: "Ajoutée le {{date}} · {{formatted}} lignes",
  noCopy:
    "Elle n’est que dans la base de données de Hootshelf : un autre fichier porte déjà, à côté de l’audio, le nom qu’il lui faudrait, ou il est impossible d’écrire dans le dossier.",
  download: "Télécharger (VTT)",
  remove: "Supprimer",
  removeTitle: "Supprimer la transcription ?",
  removeText:
    "Plus personne ne pourra chercher une phrase dans ce livre audio. Le livre audio est conservé.",
  chosen: "Est-ce correct ?",
  wholeBook: "Livre audio entier",
  lines_one: "{{formatted}} ligne",
  lines_other: "{{formatted}} lignes",
  noLines: "aucune ligne",
  replaces: "La transcription actuelle sera remplacée.",
  save: "Enregistrer la transcription",
  chooseOthers: "Choisir d’autres fichiers",
  saved: "Transcription enregistrée",
  refused: {
    unknownLength:
      "Hootshelf n’a pas pu lire la durée de « {{track}} », les temps qui suivent seraient donc faux. Ce livre audio ne peut pas avoir de transcription.",
    wrongNumber_one:
      "Ce livre audio a un seul fichier et vous en avez choisi {{files}}. Choisissez une seule transcription.",
    wrongNumber_other:
      "Ce livre audio a {{formatted}} fichiers et vous en avez choisi {{files}}. Choisissez une transcription pour l’ensemble, ou une par fichier.",
    notWebVtt: "« {{file}} » n’est pas un fichier WebVTT.",
    noLines: "« {{file}} » ne contient aucune ligne.",
    afterEnd:
      "« {{file}} » contient une ligne à {{start}}, mais son audio se termine à {{end}}. Appartient-il à un autre livre audio ?",
    replaced:
      "Ce livre audio a été remplacé entre-temps. Fermez cette fenêtre et réessayez.",
    tooLarge: "Ces fichiers sont trop volumineux.",
  },
  replaceAudiobook:
    "S’il a une transcription, elle sera aussi supprimée, sauf si les nouveaux fichiers en apportent une.",
  search: "Rechercher dans le livre audio",
  searchField: "Une phrase dont vous vous souvenez",
  searchAll: "Rechercher dans les livres audio",
  inAudiobooks: "Dans les livres audio",
  showAll: "Tout afficher",
  nothing: "Aucune phrase trouvée.",
  typeMore: "Saisissez au moins trois lettres.",
  tooMany:
    "Voici les {{formatted}} premiers résultats. Ajoutez un mot pour en voir moins.",
  playFrom: "Écouter à partir de {{time}}",
} satisfies Translation<"transcripts">;
