import type { Translation } from "../types.ts";

export default {
  title: "Importer des e-books",
  subtitle:
    "Les fichiers EPUB et PDF copiés dans le dossier d’import du serveur, y compris une bibliothèque Calibre",
  empty:
    "Le dossier d’import ne contient aucun e-book. Copiez des fichiers EPUB ou PDF, ou une bibliothèque Calibre, dans le dossier _import du dossier des e-books, puis vérifiez à nouveau.",
  inAudiobookFolder:
    "Certains de ces e-books se trouvent dans le dossier _import du dossier des livres audio. À partir de la version 2, ils n’y seront plus cherchés : copiez désormais les e-books dans le dossier _import du dossier des e-books.",
  checkAgain: "Vérifier à nouveau",
  reading: "Analyse du dossier d’import…",
  actionLabel: "Action pour {{title}}",
  actions: {
    new: "Nouveau livre",
    attach: "Ajouter à « {{title}} »",
    skip: "Ignorer",
  },
  series: "{{name}}, tome {{position}}",
  calibre: "Calibre",
  catalogues: "Catalogues",
  fetch: {
    action: "Chercher {{title}} dans les catalogues",
    revert: "Revenir aux informations d’origine ({{source}})",
    files: "fichier",
    notFound: "Aucun catalogue ne connaît ce livre.",
    unavailable: "Les catalogues sont injoignables. Réessayez plus tard.",
    byIsbn: "Trouvé par ISBN.",
    otherBook: "L’ISBN du fichier est celui de « {{title}} ».",
    byTitle: "Trouvé par titre et auteur.",
    chooseAnother: "En choisir un autre",
    unsure: "Les catalogues ne savent pas exactement de quel livre il s’agit.",
    choose: "Choisir le livre",
    which: "De quel livre s’agit-il ?",
    pending_one:
      "{{count}} nouveau livre n’a pas encore d’informations des catalogues.",
    pending_other:
      "{{count}} nouveaux livres n’ont pas encore d’informations des catalogues.",
    start: "Chercher les informations",
    running: "Recherche dans les catalogues ({{done}} sur {{total}})…",
    stop: "Arrêter la recherche",
  },
  problems: {
    duplicate_file: "Déjà dans la bibliothèque",
    format_exists: "Le livre correspondant a déjà un fichier de ce format",
    unsupported_file: "Ni EPUB ni PDF",
    unreadable_file: "Le fichier n’a pas pu être lu",
    file_too_large: "Trop volumineux",
    isbn_taken: "Un autre livre a cet ISBN",
    not_found: "N’est plus dans le dossier d’import",
    other: "N’a pas pu être ajouté",
  },
  openBook: "Ouvrir le livre",
  start_one: "Importer {{count}} livre",
  start_other: "Importer {{count}} livres",
  nothingChosen: "Aucun élément choisi pour l’import",
  progress: "Import : {{done}} sur {{count}}",
  stop: "Arrêter",
  stopped:
    "Import arrêté. Ce qui n’a pas été importé reste dans le dossier d’import.",
  done_one: "{{count}} livre importé.",
  done_other: "{{count}} livres importés.",
  failed_one:
    "{{count}} livre n’a pas pu être importé et reste dans le dossier d’import :",
  failed_other:
    "{{count}} livres n’ont pas pu être importés et restent dans le dossier d’import :",
  toLibrary: "Aller à la bibliothèque",
  audiobooks: {
    title: "Importer des livres audio",
    subtitle: "Les livres audio copiés dans le dossier d’import du serveur.",
    guide: "Vous venez d’Audible ?",
    empty:
      "Le dossier d’import ne contient aucun livre audio. Copiez-les dans le dossier _import du dossier des livres audio, attendez la fin de la copie, puis vérifiez à nouveau.",
    missing: "Il manque : {{gaps}}.",
    gaps: {
      authors: "l’auteur",
      description: "la description",
      genre: "le genre",
      publishedYear: "l’année",
      cover: "la couverture",
    },
    pending_one:
      "Il manque à {{count}} nouveau livre des détails que les catalogues connaissent peut-être.",
    pending_other:
      "Il manque à {{count}} nouveaux livres des détails que les catalogues connaissent peut-être.",
    problems: {
      unreadable_file:
        "Un fichier n’a pas pu être lu. Est-il encore en cours de copie ?",
      format_exists: "Le livre correspondant a déjà un livre audio",
      mixed_folder:
        "Fichiers de plusieurs livres audio. Rangez-les dans un dossier par livre.",
      crowded_folder:
        "Ce dossier contient aussi d’autres livres. Déplacez-les d’abord.",
      changed:
        "Les fichiers ont changé entre-temps. Attendez la fin de la copie, puis vérifiez à nouveau.",
    },
  },
  readingHistory: {
    title: "Importer l’historique de lecture",
    subtitle: "Depuis Goodreads ou StoryGraph",
    uploadTitle: "Choisir un export CSV",
    uploadHint:
      "Envoyez un fichier CSV exporté de Goodreads ou StoryGraph. Rien n’est ajouté tant que vous n’avez pas vérifié et confirmé l’aperçu.",
    chooseFile: "Choisir un fichier CSV",
    parsing: "Analyse du CSV et comparaison avec votre bibliothèque…",
    unsupportedFormat:
      "Ce fichier n’est pas reconnu comme un export CSV de Goodreads ou StoryGraph.",
    emptyCsv: "Ce fichier CSV ne contient aucun livre à importer.",
    source: {
      goodreads: "Export Goodreads",
      storygraph: "Export StoryGraph",
    },
    filters: {
      all: "Tous ({{count}})",
      matched: "Associés ({{count}})",
      lookedUp: "Trouvés ({{count}})",
      notFound: "Introuvables ({{count}})",
      alreadyImported: "Déjà importés ({{count}})",
    },
    lookup: {
      pending_one:
        "{{count}} livre n’a pas encore été cherché dans les catalogues.",
      pending_other:
        "{{count}} livres n’ont pas encore été cherchés dans les catalogues.",
      running: "Recherche dans les catalogues ({{done}} sur {{total}})…",
      start: "Chercher dans les catalogues",
      resume: "Reprendre la recherche",
      stop: "Arrêter la recherche",
      unavailable:
        "Les catalogues sont injoignables. Vous pouvez reprendre plus tard ou importer avec les informations du CSV.",
    },
    badges: {
      matchedIsbn: "Dans la bibliothèque (ISBN)",
      matchedTitle: "Dans la bibliothèque (titre et auteur)",
      lookedUp: "Trouvé dans les catalogues",
      notFound: "Introuvable dans les catalogues",
      pending: "Pas encore vérifié",
      alreadyImported: "Déjà dans votre historique de lecture",
    },
    statuses: {
      read: "Lu",
      reading: "En cours",
      want: "À lire",
      abandoned: "Abandonné",
    },
    notices: {
      skipped_one:
        "{{count}} ligne du fichier n’a pas de titre et a été ignorée.",
      skipped_other:
        "{{count}} lignes du fichier n’ont pas de titre et ont été ignorées.",
      repeated_one: "{{count}} livre apparaît plusieurs fois dans le fichier.",
      repeated_other:
        "{{count}} livres apparaissent plusieurs fois dans le fichier.",
      unreadable_one:
        "{{count}} entrée contient une date, un nombre de pages ou une note illisible.",
      unreadable_other:
        "{{count}} entrées contiennent une date, un nombre de pages ou une note illisible.",
    },
    hints: {
      repeated: "Même livre qu’à la ligne {{line}} du fichier",
      dates: "Date illisible",
      pages: "Nombre de pages illisible",
      rating: "Note illisible",
    },
    columns: {
      book: "Livre",
      match: "Correspondance",
      action: "Action",
    },
    actions: {
      match: "Associer à « {{title}} »",
      create: "Ajouter le livre (non possédé)",
      skip: "Ignorer",
    },
    actionLabel: "Action pour {{title}}",
    start_one: "Importer {{count}} entrée",
    start_other: "Importer {{count}} entrées",
    nothingChosen: "Aucun élément choisi pour l’import",
    importing: "Import de l’historique de lecture…",
    discard: "Recommencer",
    doneSummary:
      "Import terminé. Entrées de lecture : {{readings}}, nouveaux livres : {{books}}, éléments ignorés : {{skipped}}.",
    toReading: "Voir mes lectures",
    toStatistics: "Voir les statistiques",
  },
} satisfies Translation<"imports">;
