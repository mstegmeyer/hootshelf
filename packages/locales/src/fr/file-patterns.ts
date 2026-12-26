import type { Translation } from "../types.ts";

export default {
  demoNotice: "Dans la démo, les modèles ne peuvent pas être modifiés.",
  layouts: {
    label: "Organisation",
    title: "Auteur / Titre",
    series: "Auteur / Série / Titre",
    flat: "Sans dossiers d’auteur",
    own: "Modèles personnalisés",
  },
  ownHint: "Composés de mots comme {author} et {title}",
  withoutSeries: "Sans série : {{path}}",
  fields: {
    ebook: "E-books",
    audiobook: "Livres audio en un seul fichier",
    tracks: "Livres audio en plusieurs fichiers",
  },
  insertWord: "Insérer un mot",
  wordsOpen:
    "La liste des mots est ouverte. Appuyez sur la flèche vers le bas pour en choisir un.",
  wordsHint:
    "Si un livre n’a pas de série, {series} et {number - } sont omis, tiret compris.",
  preview: "Aperçu",
  hidePreview: "Masquer l’aperçu",
  noSeries: "(sans série)",
  more: "et {{count}} autres",
  move: {
    ebooks_one: "{{count}} e-book",
    ebooks_other: "{{count}} e-books",
    audiobooks_one: "{{count}} livre audio",
    audiobooks_other: "{{count}} livres audio",
    title: "Déplacer {{files}} ?",
    titleBoth: "Déplacer {{ebooks}} et {{audiobooks}} ?",
    synced:
      "Les dossiers que vous synchronisez, par exemple avec une liseuse, sont de nouveau synchronisés.",
    now: "Avant",
    // biome-ignore lint/suspicious/noThenProperty: a translation key, never a function
    then: "Après",
    confirm: "Enregistrer et déplacer",
  },
  moving: "Déplacement : {{done}} sur {{total}}",
  saved: "Enregistré",
  notMoved_one:
    "{{count}} fichier n’a pas pu être déplacé. Le journal du serveur indique pourquoi.",
  notMoved_other:
    "{{count}} fichiers n’ont pas pu être déplacés. Le journal du serveur indique pourquoi.",
  checking: "Vérification des fichiers…",
  errors: {
    filesMoving:
      "Rien n’a été enregistré, car des fichiers étaient en cours de déplacement. Enregistrez à nouveau une fois terminé.",
    invalidPattern: "Le serveur n’accepte pas ces modèles. Rechargez la page.",
  },
  problems: {
    empty: "Saisissez un modèle ou choisissez une organisation.",
    tooLong: "Un modèle compte au maximum 200 caractères.",
    brace: "Une accolade n’a pas sa paire.",
    severalWords: "Une paire d’accolades ne contient qu’un seul mot : {{part}}",
    unknownWord: "Le mot {{part}} n’existe pas.",
    use: "Utiliser {{word}}",
    slashInBraces: "Placez le / hors des accolades : {{part}}",
    noTitle: "Ajoutez {title} pour que chaque livre ait son propre nom.",
    noFolder:
      "Ajoutez un / après {title} pour que les fichiers partagent un dossier.",
    noTrack: "Ajoutez {track} pour que chaque fichier ait son propre nom.",
    trackBeforeFolder: "Placez {{part}} après le dossier contenant {title}.",
  },
} satisfies Translation<"file-patterns">;
