import type { Translation } from "../types.ts";

export default {
  title: "Lecture",
  subtitle_one: "{{name}} · {{count}} livre terminé en {{year}}",
  subtitle_other: "{{name}} · {{count}} livres terminés en {{year}}",
  statuses: {
    want: "À lire",
    reading: "En cours",
    read: "Lu",
    abandoned: "Abandonné",
  },
  page: "Page {{page}}",
  pageOf: "Page {{page}} sur {{total}}",
  timeOf: "{{time}} sur {{total}}",
  percent: "{{percent}} %",
  notInLibrary: "Pas dans la bibliothèque",
  borrowedFrom: "Emprunté à {{name}}",
  showAll: "Tout afficher",
  showLess: "Afficher moins",
  loadMore: "Charger plus",
  movedToast: {
    page: "« {{title}} » est à la page {{page}}",
    time: "« {{title}} » est à {{time}}",
  },
  finishedToast: {
    marked: "« {{title}} » marqué comme lu",
    markedOnly: "« {{title}} » marqué comme lu. {{reason}}",
    undo: "Annuler",
    rate: "Noter",
  },
  abandonedToast: {
    marked: "« {{title}} » abandonné",
  },
  notSavedToast: {
    message:
      "Non enregistré pour « {{title}} » : {{place}}. Une entrée d’aujourd’hui est plus avancée.",
    openBook: "Ouvrir le livre",
  },
  format: {
    question: "Comment l’avez-vous lu ?",
    readAs: "Format de lecture",
  },
  review: {
    title: "Note, commentaire, format et dates",
    rating: "Votre note",
    stars: "Note : {{rating}} sur 5",
    note: "Commentaire",
    noteAndDates: "Commentaire, format et dates",
    visible: "Votre note et votre commentaire sont visibles par tout le foyer.",
  },
  book: {
    title: "Lecture",
    notSet: "Non défini",
    status: "Statut de lecture",
    clear: "Effacer le statut",
    cleared: "Statut effacé",
    statusOf: "Votre statut pour « {{title}} »",
    wantSince: "Sur votre liste depuis le {{date}}",
    updateProgress: "Mettre à jour",
    started: "Commencé le {{date}}",
    startedUndated: "Date de début inconnue",
    finishedOn: "Terminé le {{date}}",
    finishedUndated: "Terminé, date inconnue",
    startedEndUnknown: "Commencé le {{date}}, date de fin inconnue",
    notFinished: "Pas encore terminé",
    notFinishedTitle: "Pas encore terminé ?",
    notFinishedText:
      "Votre note, votre commentaire et la date de fin seront supprimés.",
    notFinishedDone: "De nouveau « En cours »",
    stoppedOn: "Abandonné le {{date}}",
    sinceDay: "Depuis le {{date}}",
    sinceToday: "En cours depuis aujourd’hui",
    stoppedToday:
      "Arrêté aujourd’hui. Il reste dans votre journal et vous pouvez le reprendre.",
    noProgress: "Aucune progression enregistrée",
    history_one: "Déjà lu une fois",
    history_other: "Déjà lu {{count}} fois",
    historyFinished: ", terminé en {{month}}",
  },
  buy: {
    link: "Acheter ce livre",
    note: "Ouvre une page web avec des liens vers plusieurs librairies. Le développeur touche une commission sur les achats effectués auprès de certaines d’entre elles.",
    url: "https://hootshelf.com/buy/?isbn={{isbn}}",
  },
  household: {
    title: "Foyer",
    readOn: "Lu, terminé en {{month}}",
    readingSince: "En cours depuis le {{date}}",
    readingNow: "Lecture en cours",
    empty: "Aucune activité de lecture dans le foyer pour l’instant.",
    showMore: "Afficher plus",
    activity: {
      started: "{{name}} a commencé <1>{{title}}</1>",
      finished: "{{name}} a terminé <1>{{title}}</1>",
      abandoned: "{{name}} a abandonné <1>{{title}}</1>",
      added: "{{name}} a ajouté <1>{{title}}</1>",
      addedTwo: "{{name}} a ajouté <1>{{first}}</1> et <2>{{second}}</2>",
      addedMany_one:
        "{{name}} a ajouté <1>{{first}}</1>, <2>{{second}}</2> et {{count}} autre livre",
      addedMany_other:
        "{{name}} a ajouté <1>{{first}}</1>, <2>{{second}}</2> et {{count}} autres livres",
      ownStarted: "Vous avez commencé <1>{{title}}</1>",
      ownFinished: "Vous avez terminé <1>{{title}}</1>",
      ownAbandoned: "Vous avez abandonné <1>{{title}}</1>",
      ownAdded: "Vous avez ajouté <1>{{title}}</1>",
      ownAddedTwo: "Vous avez ajouté <1>{{first}}</1> et <2>{{second}}</2>",
      ownAddedMany_one:
        "Vous avez ajouté <1>{{first}}</1>, <2>{{second}}</2> et {{count}} autre livre",
      ownAddedMany_other:
        "Vous avez ajouté <1>{{first}}</1>, <2>{{second}}</2> et {{count}} autres livres",
    },
  },
  progress: {
    title: "Mettre à jour la progression",
    page: "Je suis à la page",
    of: "sur {{total}}",
    totalPages: "Nombre de pages",
    totalPagesHint:
      "Le nombre de pages du livre n’est pas encore connu ; il sera enregistré avec le livre.",
    percent: "{{percent}} %",
    unit: "Unité",
    unitPage: "Page",
    unitTime: "Temps",
    time: "Temps atteint",
    sinceTime: "{{amount}} depuis la dernière fois",
    since_one: "{{count}} page depuis la dernière fois",
    since_other: "{{count}} pages depuis la dernière fois",
    beyondLastPage_one:
      "Ce livre a {{count}} page. Si votre édition en a plus, changez le nombre de pages sous « Modifier les informations ».",
    beyondLastPage_other:
      "Ce livre a {{count}} pages. Si votre édition en a plus, changez le nombre de pages sous « Modifier les informations ».",
    date: "Lu le",
    finished: "J’ai terminé le livre",
    outranked:
      "Votre progression reste « {{place}} » du {{date}}, car cette entrée est plus récente ou plus avancée. Supprimez-la ci-dessous pour enregistrer moins.",
    entries: "Enregistré jusqu’ici",
    entriesHint: "Supprimez l’entrée erronée, puis enregistrez la bonne.",
    entryCount_one: "{{count}} entrée",
    entryCount_other: "{{count}} entrées",
    removeEntry: "Supprimer « {{place}} » du {{date}}",
    entryRemoved: "Entrée supprimée : {{place}}",
  },
  refused: {
    notReading: "Vous ne lisez plus ce livre.",
    beyondLastPage_one:
      "Le livre n’a que {{count}} page. Si votre édition en a plus, changez le nombre de pages sous « Modifier les informations ».",
    beyondLastPage_other:
      "Le livre n’a que {{count}} pages. Si votre édition en a plus, changez le nombre de pages sous « Modifier les informations ».",
    finished: "Un livre terminé ne peut pas être abandonné.",
    beyondEnd: "Le livre audio ne dure que {{total}}.",
    invalid: "Vérifiez les numéros de page.",
    notFinished: "Le livre n’est plus marqué comme lu.",
    endsBeforeStart: "La date de fin ne peut pas précéder la date de début.",
  },
  want: {
    title: "À lire",
    borrowed: "Emprunté",
    empty: "Aucun livre de votre liste n’est à portée de main.",
    menu: "Options pour {{title}}",
  },
  wishlist: {
    title: "Liste d’envies",
    empty: "Votre liste d’envies est vide.",
  },
  finished: {
    inLibrary: "Dans la bibliothèque",
    empty: "Aucun livre terminé en {{year}}.",
  },
  abandoned: {
    pickUp: "Reprendre",
  },
  changeEntry: "Modifier votre entrée",
} satisfies Translation<"reading">;
