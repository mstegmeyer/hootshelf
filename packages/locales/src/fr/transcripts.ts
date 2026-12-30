import type { Translation } from "../types.ts";

export default {
  add: "Ajouter une transcription",
  manage: "Gérer la transcription",
  title: "Transcription",
  intro:
    "Avec une transcription, vous pouvez chercher une phrase dans ce livre audio, écouter à partir de là et suivre le texte pendant l’écoute.",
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
    "Plus personne ne pourra chercher une phrase dans ce livre audio ni en suivre le texte. Le livre audio est conservé.",
  chosen: "Est-ce correct ?",
  wholeBook: "Livre audio entier",
  lines_one: "{{formatted}} ligne",
  lines_other: "{{formatted}} lignes",
  noLines: "aucune ligne",
  replaces: "La transcription actuelle sera remplacée.",
  save: "Enregistrer la transcription",
  chooseOthers: "Choisir d’autres fichiers",
  saved: "Transcription enregistrée",
  done: "OK",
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
  outdatedTitle: "Ce livre audio a été remplacé",
  outdatedText:
    "Cet appareil a encore l’ancien. Le nouveau se télécharge tout seul en Wi‑Fi une fois le lecteur fermé. Vous pourrez ensuite écouter cette phrase.",
  readAlong: {
    action: "Transcription",
    close: "Fermer la transcription",
    back: "Revenir à la ligne en cours",
    end: "Transcrit jusqu’ici",
  },
  transcribe: {
    action: "Transcrire dans ce navigateur",
    continue: "Continuer ({{done}} sur {{total}} déjà fait)",
    language: "Langue parlée",
    chooseLanguage: "Choisissez une langue",
    model: {
      label: "Modèle vocal",
      best: {
        title: "Meilleure qualité",
        text: "Fait le moins d’erreurs, mais prend plus de temps et demande plus de mémoire.",
      },
      small: {
        title: "Petit",
        text: "Plus rapide et moins gourmand en mémoire, mais comprend mal plus de mots.",
      },
      maker: "Créé par {{name}}",
      converter: "Version pour navigateur par {{name}}",
    },
    energy:
      "Cela consomme beaucoup d’énergie et l’appareil peut devenir très chaud. Laissez-le branché.",
    firstTime:
      "La première fois, {{size}} sont téléchargés depuis Hugging Face et le modèle est conservé dans ce navigateur. L’audio reste dans votre foyer.",
    mobileData: "De préférence pas avec les données mobiles.",
    loadingModel: "Chargement du modèle vocal : {{loaded}} sur {{total}}",
    running: "Transcription en cours",
    progress: "{{done}} sur {{total}}",
    left: "encore environ {{time}}",
    keepOpen:
      "Gardez cet onglet ouvert et l’ordinateur éveillé. Vous pouvez continuer à utiliser Hootshelf.",
    keepVisible:
      "Gardez cet onglet visible et l’ordinateur éveillé : Safari se met en pause peu après que l’onglet est masqué ou recouvert. Vous pouvez continuer à utiliser Hootshelf.",
    keepInFront: "Gardez cette page ouverte au premier plan et l’écran allumé.",
    stop: "Arrêter",
    waiting:
      "Ce livre audio est le prochain dans la file, après « {{title}} ».",
    leaveLine: "Retirer de la file",
    offline:
      "Pas de connexion au serveur. Les lignes sont conservées et envoyées plus tard.",
    shell: "Transcription de « {{title}} »",
    shellMore_one: "{{formatted}} autre en attente",
    shellMore_other: "{{formatted}} autres en attente",
    done: "« {{title}} » est transcrit",
    failed: "La transcription de « {{title}} » s’est interrompue",
    upTo: "Transcrit jusqu’à {{time}}. Vous pouvez déjà chercher dans cette partie.",
    made_one:
      "Créée dans le navigateur le {{date}} avec {{model}} · {{formatted}} ligne",
    made_other:
      "Créée dans le navigateur le {{date}} avec {{model}} · {{formatted}} lignes",
    again: "Transcrire à nouveau",
    startOver: "Recommencer",
    otherDevice:
      "Cette transcription a été commencée avec {{model}}, qui ne fonctionne pas ici. Continuez-la sur un ordinateur ou recommencez ici. Ce qui est déjà fait sera remplacé.",
    modelGone:
      "Cette transcription a été commencée avec {{model}}, que Hootshelf ne propose plus. Vous pouvez seulement recommencer. Ce qui est déjà fait sera remplacé.",
    cannot: {
      noHttps: "La transcription nécessite une connexion HTTPS.",
      howHttps: "Comment la mettre en place",
      noGraphics:
        "Ce navigateur ou la puce graphique de cet appareil ne peut pas faire tourner le modèle vocal. Essayez avec une version récente de Chrome, Safari ou Firefox.",
      language:
        "Le modèle vocal ne connaît pas la langue de ce livre audio ({{language}}).",
    },
    ended: {
      movedOn:
        "Cette transcription a été modifiée ailleurs, elle s’est donc arrêtée ici.",
      noModel:
        "Impossible de charger le modèle vocal. Vérifiez la connexion internet et réessayez.",
      unreadable:
        "Ce navigateur ne peut pas lire les fichiers de ce livre audio.",
      broken:
        "La transcription s’est arrêtée à cause d’une erreur. Ce qui était fait est enregistré.",
    },
  },
} satisfies Translation<"transcripts">;
