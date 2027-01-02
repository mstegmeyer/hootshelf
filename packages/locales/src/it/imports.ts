import type { Translation } from "../types.ts";

export default {
  title: "Importa e-book",
  subtitle:
    "EPUB e PDF copiati nella cartella di importazione sul server, anche una biblioteca di Calibre",
  empty:
    "Nella cartella di importazione non ci sono e-book. Copia file EPUB o PDF, oppure una biblioteca di Calibre, in _import nella cartella degli e-book, poi controlla di nuovo.",
  inAudiobookFolder:
    "Alcuni di questi e-book si trovano in _import nella cartella degli audiolibri. Dalla versione 2 non verranno più cercati lì: d’ora in poi copia gli e-book in _import nella cartella degli e-book.",
  checkAgain: "Controlla di nuovo",
  reading: "Lettura della cartella di importazione…",
  actions: {
    attach: "Aggiungi a “{{title}}”",
  },
  series: "{{name}}, volume {{position}}",
  calibre: "Calibre",
  catalogues: "Cataloghi",
  fetch: {
    action: "Recupera i dettagli di {{title}} dai cataloghi",
    revert: "Torna ai dettagli di {{source}}",
    files: "questo file",
    notFound: "Nessun catalogo conosce questo libro.",
    unavailable: "I cataloghi non sono raggiungibili. Riprova più tardi.",
    byIsbn: "Trovato per ISBN.",
    otherBook: "L’ISBN del file è di “{{title}}”.",
    byTitle: "Trovato per titolo e autore.",
    chooseAnother: "Scegli un altro",
    unsure: "I cataloghi non sanno con certezza quale libro sia.",
    choose: "Scegli il libro",
    which: "Quale libro è?",
  },
  problems: {
    edition_unanswered: "I cataloghi non hanno risposto per l’edizione scelta",
    duplicate_file: "Già nella biblioteca",
    format_exists: "Il libro corrispondente ha già un file in questo formato",
    unsupported_file: "Non è un EPUB o un PDF",
    unreadable_file: "Impossibile leggere il file",
    file_too_large: "Troppo grande",
    isbn_taken: "Un altro libro ha questo ISBN",
    not_found: "Non è più nella cartella di importazione",
    other: "Impossibile aggiungerlo",
  },
  openBook: "Apri libro",
  start_one: "Importa {{count}} libro",
  start_other: "Importa {{count}} libri",
  progress: "Importati {{done}} di {{count}}",
  stop: "Interrompi",
  stopped:
    "Importazione interrotta. Ciò che non è stato importato è ancora nella cartella di importazione.",
  groups: {
    ready_one: "{{formatted}} pronto.",
    ready_other: "{{formatted}} pronti.",
    decision_one: "{{formatted}} richiede una decisione.",
    decision_other: "{{formatted}} richiedono una decisione.",
    problem_one: "{{formatted}} non si può leggere.",
    problem_other: "{{formatted}} non si possono leggere.",
    here_one: "{{formatted}} è già nella biblioteca.",
    here_other: "{{formatted}} sono già nella biblioteca.",
  },
  nothingToDo: "Niente da fare.",
  yourTurn: "Tocca a te.",
  showList: "Mostra l’elenco",
  hideList: "Nascondi l’elenco",
  leaveOut: "Lascia fuori",
  putBack: "Rimetti",
  leftOut: "Lasciato fuori",
  itsNew: "È un libro nuovo",
  addTo: "Aggiungi al libro in {{place}}",
  addToIt: "Aggiungi al tuo libro",
  lookFor: "Cercalo",
  oneMore: "Uno in più è pronto",
  couldBe: "{{title}} potrebbe essere uno di questi:",
  hereAlready: "{{title}}: il libro ha già un file di questo formato.",
  replaceFile: "Sostituisci il file nella pagina di {{title}}",
  lookAtThem: "Guardali",
  backToRest: "Torna al resto",
  importMore_one: "Importane ancora {{count}}",
  importMore_other: "Importane ancora {{count}}",
  arrived_one: "{{formatted}} libro nuovo nella tua biblioteca",
  arrived_other: "{{formatted}} libri nuovi nella tua biblioteca",
  failed_one:
    "Non è stato possibile importare {{count}} elemento, che resta nella cartella di importazione.",
  failed_other:
    "Non è stato possibile importare {{count}} elementi, che restano nella cartella di importazione.",
  audiobooks: {
    title: "Importa audiolibri",
    subtitle: "Audiolibri copiati nella cartella di importazione sul server.",
    guide: "Vieni da Audible?",
    empty:
      "Nella cartella di importazione non ci sono audiolibri. Copiali in _import nella cartella degli audiolibri, aspetta che la copia sia finita, poi controlla di nuovo.",
    missing: "Manca: {{gaps}}.",
    gaps: {
      authors: "l’autore",
      description: "la descrizione",
      genre: "il genere",
      publishedYear: "l’anno",
      cover: "la copertina",
    },
    problems: {
      unreadable_file:
        "Impossibile leggere un file. È ancora in corso la copia?",
      format_exists: "Il libro corrispondente ha già un audiolibro",
      mixed_folder:
        "File di più audiolibri. Ordinali in una cartella per ogni libro.",
      crowded_folder:
        "In questa cartella ci sono anche altri libri. Spostali prima.",
      changed:
        "Nel frattempo i file sono cambiati. Aspetta che la copia sia finita, poi controlla di nuovo.",
    },
  },
  readingHistory: {
    title: "Importa cronologia di lettura",
    subtitle: "Da Goodreads o StoryGraph",
    uploadTitle: "Scegli un’esportazione CSV",
    uploadHint:
      "Carica un file CSV esportato da Goodreads o StoryGraph. Non viene aggiunto nulla finché non controlli e confermi l’anteprima.",
    chooseFile: "Scegli file CSV",
    parsing: "Lettura del CSV e confronto con la biblioteca…",
    unsupportedFormat:
      "Questo file non è un’esportazione CSV di Goodreads o StoryGraph riconosciuta.",
    emptyCsv: "Questo file CSV non contiene libri da importare.",
    source: {
      goodreads: "CSV di Goodreads",
      storygraph: "CSV di StoryGraph",
    },
    filters: {
      all: "Tutti ({{count}})",
      matched: "Abbinati ({{count}})",
      lookedUp: "Nei cataloghi ({{count}})",
      notFound: "Non trovati ({{count}})",
      alreadyImported: "Già importati ({{count}})",
    },
    lookup: {
      pending_one: "{{count}} libro non ancora cercato nei cataloghi.",
      pending_other: "{{count}} libri non ancora cercati nei cataloghi.",
      running: "Ricerca dei dettagli nei cataloghi ({{done}} di {{total}})…",
      start: "Cerca nei cataloghi",
      resume: "Riprendi la ricerca",
      stop: "Interrompi la ricerca",
      unavailable:
        "Non è stato possibile raggiungere i cataloghi. Puoi riprendere più tardi o importare con i dettagli del CSV.",
    },
    badges: {
      matchedIsbn: "In biblioteca (ISBN)",
      matchedTitle: "In biblioteca (titolo e autore)",
      lookedUp: "Trovato nei cataloghi",
      notFound: "Non trovato nei cataloghi",
      pending: "Non ancora cercato",
      alreadyImported: "Già nella tua cronologia di lettura",
    },
    statuses: {
      read: "Letto",
      reading: "In lettura",
      want: "Da leggere",
      abandoned: "Abbandonato",
    },
    notices: {
      skipped_one:
        "{{count}} riga del file non ha un titolo ed è stata esclusa.",
      skipped_other:
        "{{count}} righe del file non hanno un titolo e sono state escluse.",
      repeated_one: "{{count}} libro compare più di una volta nel file.",
      repeated_other: "{{count}} libri compaiono più di una volta nel file.",
      unreadable_one:
        "{{count}} voce ha una data, un numero di pagine o una valutazione illeggibile.",
      unreadable_other:
        "{{count}} voci hanno una data, un numero di pagine o una valutazione illeggibile.",
    },
    hints: {
      repeated: "Stesso libro della riga {{line}} del file",
      dates: "Data illeggibile",
      pages: "Numero di pagine illeggibile",
      rating: "Valutazione illeggibile",
    },
    columns: {
      book: "Libro",
      match: "Abbinamento",
      action: "Azione",
    },
    actions: {
      match: "Abbina a “{{title}}”",
      create: "Aggiungi libro (non posseduto)",
      skip: "Salta",
    },
    actionLabel: "Cosa fare con {{title}}",
    start_one: "Importa {{count}} voce",
    start_other: "Importa {{count}} voci",
    nothingChosen: "Nessuna voce selezionata",
    discard: "Ricomincia",
    doneSummary:
      "Voci di lettura importate: {{readings}} (nuovi libri: {{books}}, voci saltate: {{skipped}}).",
    toReading: "Vai a Lettura",
    toStatistics: "Vai a Statistiche",
  },
} satisfies Translation<"imports">;
