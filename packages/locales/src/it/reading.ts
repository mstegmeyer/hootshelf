import type { Translation } from "../types.ts";

export default {
  title: "Lettura",
  subtitle_one: "{{name}} · {{count}} libro finito nel {{year}}",
  subtitle_other: "{{name}} · {{count}} libri finiti nel {{year}}",
  statuses: {
    want: "Da leggere",
    reading: "In lettura",
    read: "Letto",
    // The soft hyphen lets the word break in the narrow buttons on phones.
    abandoned: "Abban\u00addonato",
  },
  page: "Pagina {{page}}",
  pageOf: "Pagina {{page}} di {{total}}",
  timeOf: "{{time}} di {{total}}",
  percent: "{{percent}}%",
  notInLibrary: "Non in biblioteca",
  borrowedFrom: "Prestato da {{name}}",
  showAll: "Mostra tutto",
  showLess: "Mostra meno",
  loadMore: "Carica altri",
  movedToast: {
    page: "“{{title}}” è a pagina {{page}}",
    time: "“{{title}}” è a {{time}}",
  },
  finishedToast: {
    marked: "“{{title}}” segnato come letto",
    markedOnly: "“{{title}}” segnato come letto. {{reason}}",
    undo: "Annulla",
    rate: "Valuta",
  },
  abandonedToast: {
    marked: "“{{title}}” abbandonato",
  },
  notSavedToast: {
    message:
      "Non salvato per “{{title}}”: {{place}}. Una voce di oggi è più avanti nel libro.",
    openBook: "Apri libro",
  },
  format: {
    question: "Come l’hai letto?",
    readAs: "Formato di lettura",
  },
  review: {
    title: "Valutazione, nota, formato e date",
    rating: "La tua valutazione",
    stars: "{{rating}} su 5 stelle",
    note: "Nota",
    noteAndDates: "Nota, formato e date",
    dateUnknown: "Data sconosciuta",
    visible:
      "La tua valutazione e la tua nota sono visibili a chiunque viva in casa.",
  },
  book: {
    title: "Lettura",
    notSet: "Non impostato",
    status: "Stato di lettura",
    clear: "Rimuovi stato",
    cleared: "Stato rimosso",
    statusOf: "Il tuo stato di “{{title}}”",
    more: "Altre opzioni per il tuo stato di lettura",
    wantSince: "Aggiunto alla tua lista: {{date}}",
    updateProgress: "Aggiorna progressi",
    started: "Iniziato: {{date}}",
    startedUndated: "Data di inizio sconosciuta",
    finishedOn: "Finito: {{date}}",
    finishedUndated: "Finito, data sconosciuta",
    startedEndUnknown: "Iniziato: {{date}}, data di fine sconosciuta",
    notFinished: "Non ancora finito",
    notFinishedTitle: "Non l’hai ancora finito?",
    notFinishedText:
      "Verranno rimosse la tua valutazione, la tua nota e la data di fine.",
    notFinishedDone: "Di nuovo in lettura",
    stoppedOn: "Interrotto: {{date}}",
    sinceDay: "Dal {{date}}",
    sinceToday: "In lettura da oggi",
    stoppedToday: "Interrotto oggi. Resta nel tuo diario e puoi riprenderlo.",
    noProgress: "Ancora nessun progresso registrato",
    history_one: "Già letto una volta",
    history_other: "Già letto {{count}} volte",
    historyFinished: ", finito: {{month}}",
  },
  buy: {
    link: "Compra questo libro",
    note: "Apre una pagina web con link a varie librerie online. Lo sviluppatore riceve una commissione sugli acquisti in alcune di esse.",
    url: "https://hootshelf.com/buy/?isbn={{isbn}}",
  },
  household: {
    title: "Casa",
    readOn: "Finito: {{month}}",
    readingSince: "In lettura, iniziato: {{date}}",
    readingNow: "In lettura adesso",
    empty: "Ancora nessuna attività di lettura in casa.",
    showMore: "Mostra altro",
    activity: {
      started: "{{name}} ha iniziato <1>{{title}}</1>",
      finished: "{{name}} ha finito <1>{{title}}</1>",
      abandoned: "{{name}} ha abbandonato <1>{{title}}</1>",
      added: "{{name}} ha aggiunto <1>{{title}}</1>",
      addedTwo: "{{name}} ha aggiunto <1>{{first}}</1> e <2>{{second}}</2>",
      addedMany_one:
        "{{name}} ha aggiunto <1>{{first}}</1>, <2>{{second}}</2> e {{count}} altro libro",
      addedMany_other:
        "{{name}} ha aggiunto <1>{{first}}</1>, <2>{{second}}</2> e altri {{count}} libri",
      ownStarted: "Hai iniziato <1>{{title}}</1>",
      ownFinished: "Hai finito <1>{{title}}</1>",
      ownAbandoned: "Hai abbandonato <1>{{title}}</1>",
      ownAdded: "Hai aggiunto <1>{{title}}</1>",
      ownAddedTwo: "Hai aggiunto <1>{{first}}</1> e <2>{{second}}</2>",
      ownAddedMany_one:
        "Hai aggiunto <1>{{first}}</1>, <2>{{second}}</2> e {{count}} altro libro",
      ownAddedMany_other:
        "Hai aggiunto <1>{{first}}</1>, <2>{{second}}</2> e altri {{count}} libri",
    },
  },
  progress: {
    title: "Aggiorna progressi",
    page: "Sono a pagina",
    of: "di {{total}}",
    totalPages: "Pagine totali",
    totalPagesHint:
      "Il libro non ha ancora un numero di pagine: verrà salvato insieme al libro.",
    percent: "{{percent}}%",
    unit: "Registra come",
    unitPage: "Pagina",
    unitTime: "Tempo",
    time: "Punto raggiunto",
    sinceTime: "{{amount}} dall’ultima volta",
    since_one: "{{count}} pagina dall’ultima volta",
    since_other: "{{count}} pagine dall’ultima volta",
    beyondLastPage_one:
      "Questo libro ha {{count}} pagina. Se la tua edizione ne ha di più, cambia il numero di pagine in “Modifica dettagli”.",
    beyondLastPage_other:
      "Questo libro ha {{count}} pagine. Se la tua edizione ne ha di più, cambia il numero di pagine in “Modifica dettagli”.",
    date: "Data di lettura",
    finished: "Ho finito il libro",
    outranked:
      "{{place}} ({{date}}) resta la tua posizione, perché la voce è più recente o più avanti nel libro. Per registrare un punto precedente, rimuovila qui sotto.",
    entries: "Voci registrate",
    entriesHint: "Rimuovi una voce sbagliata, poi registra quella giusta.",
    entryCount_one: "{{count}} voce",
    entryCount_other: "{{count}} voci",
    removeEntry: "Rimuovi la voce: {{place}}, {{date}}",
    entryRemoved: "Voce rimossa: {{place}}",
  },
  finishDate: {
    date: "Data di fine",
  },
  refused: {
    notReading: "Non stai più leggendo questo libro.",
    beyondLastPage_one:
      "Il libro ha solo {{count}} pagina. Se la tua edizione ne ha di più, cambia il numero di pagine in “Modifica dettagli”.",
    beyondLastPage_other:
      "Il libro ha solo {{count}} pagine. Se la tua edizione ne ha di più, cambia il numero di pagine in “Modifica dettagli”.",
    finished: "Un libro finito non si può abbandonare.",
    beyondEnd: "L’audiolibro dura solo {{total}}.",
    invalid: "Controlla i numeri di pagina.",
    notFinished: "Il libro non è più segnato come letto.",
    endsBeforeStart: "La data di fine non può precedere la data di inizio.",
  },
  tabs: {
    label: "Liste di lettura",
    reading: "In lettura",
    want: "Da leggere",
    finished: "Finiti",
    // See statuses.abandoned.
    abandoned: "Abban\u00addonati",
  },
  current: {
    title: "In lettura",
  },
  want: {
    title: "Da leggere",
    borrowed: "Preso in prestito",
    empty: "Nessun libro della tua lista è a portata di mano.",
    menu: "Altre azioni per {{title}}",
  },
  wishlist: {
    title: "Lista dei desideri",
    empty: "La tua lista dei desideri è vuota.",
  },
  finished: {
    title: "Finiti",
    undated: "Senza data",
    inLibrary: "In biblioteca",
    empty: "Nessun libro finito nel {{year}}.",
  },
  abandoned: {
    title: "Abbandonati",
    stopped: "Interrotto",
    pickUp: "Riprendi",
  },
  changeEntry: "Modifica la tua voce",
} satisfies Translation<"reading">;
