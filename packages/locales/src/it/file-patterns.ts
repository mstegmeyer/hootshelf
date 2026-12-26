import type { Translation } from "../types.ts";

export default {
  demoNotice: "Nella demo non è possibile modificare i modelli.",
  layouts: {
    label: "Struttura",
    title: "Autore / Titolo",
    series: "Autore / Serie / Titolo",
    flat: "Senza cartelle per autore",
    own: "Modelli personalizzati",
  },
  ownHint: "Composti da parole come {author} e {title}",
  withoutSeries: "Senza serie: {{path}}",
  fields: {
    ebook: "E-book",
    audiobook: "Audiolibri in un solo file",
    tracks: "Audiolibri in più file",
  },
  insertWord: "Inserisci una parola",
  wordsOpen:
    "L’elenco delle parole è aperto. Premi freccia giù per sceglierne una.",
  wordsHint:
    "Se un libro non ha una serie, {series} e {number - } vengono omessi, trattino compreso.",
  preview: "Anteprima",
  hidePreview: "Nascondi anteprima",
  noSeries: "(senza serie)",
  more: "e altri {{count}}",
  move: {
    ebooks_one: "{{count}} e-book",
    ebooks_other: "{{count}} e-book",
    audiobooks_one: "{{count}} audiolibro",
    audiobooks_other: "{{count}} audiolibri",
    title: "Spostare {{files}}?",
    titleBoth: "Spostare {{ebooks}} e {{audiobooks}}?",
    synced:
      "Le cartelle che sincronizzi, per esempio con un e-reader, vengono sincronizzate di nuovo.",
    now: "Ora",
    // biome-ignore lint/suspicious/noThenProperty: a translation key, never a function
    then: "Dopo",
    confirm: "Salva e sposta",
  },
  moving: "Spostamento di {{done}} su {{total}}",
  saved: "Salvato",
  notMoved_one:
    "Non è stato possibile spostare {{count}} file. Il log del server dice perché.",
  notMoved_other:
    "Non è stato possibile spostare {{count}} file. Il log del server dice perché.",
  checking: "Controllo dei file…",
  errors: {
    filesMoving:
      "Non è stato salvato nulla perché era in corso lo spostamento di file. Salva di nuovo quando è terminato.",
    invalidPattern: "Il server non accetta questi modelli. Ricarica la pagina.",
  },
  problems: {
    empty: "Inserisci un modello o scegli una struttura.",
    tooLong: "Un modello ha al massimo 200 caratteri.",
    brace: "A una parentesi graffa manca la compagna.",
    severalWords: "In una coppia di graffe sta una sola parola: {{part}}",
    unknownWord: "La parola {{part}} non esiste.",
    use: "Usa {{word}}",
    slashInBraces: "Metti la / fuori dalle graffe: {{part}}",
    noTitle: "Aggiungi {title}, così ogni libro ha il proprio nome.",
    noFolder:
      "Aggiungi una / dopo {title}, così i file condividono una cartella.",
    noTrack: "Aggiungi {track}, così ogni file ha il proprio nome.",
    trackBeforeFolder: "Metti {{part}} dopo la cartella con {title}.",
  },
} satisfies Translation<"file-patterns">;
