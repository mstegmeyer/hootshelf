import type { Translation } from "../types.ts";

export default {
  menu: "Trascrizione…",
  title: "Trascrizione",
  intro:
    "Con una trascrizione puoi cercare una frase in questo audiolibro e ascoltare da lì.",
  format:
    "Carica un file WebVTT (.vtt), come quelli creati da whisper.cpp e dalla maggior parte degli strumenti: uno per tutto l’audiolibro, o uno per ciascuno dei suoi file.",
  upload: "Carica una trascrizione",
  uploadAnother: "Carica un’altra",
  added_one: "Aggiunta il {{date}} · {{formatted}} riga",
  added_other: "Aggiunta il {{date}} · {{formatted}} righe",
  noCopy:
    "Si trova solo nel database di Hootshelf: accanto all’audio un altro file ha già il nome che le serve, oppure non è possibile scrivere nella cartella.",
  download: "Scarica (VTT)",
  remove: "Rimuovi",
  removeTitle: "Rimuovere la trascrizione?",
  removeText:
    "Nessuno potrà più cercare una frase in questo audiolibro. L’audiolibro resta.",
  chosen: "È tutto giusto?",
  wholeBook: "Audiolibro intero",
  lines_one: "{{formatted}} riga",
  lines_other: "{{formatted}} righe",
  noLines: "nessuna riga",
  replaces: "Sostituisce la trascrizione esistente.",
  save: "Salva trascrizione",
  chooseOthers: "Scegli altri file",
  saved: "Trascrizione salvata",
  refused: {
    unknownLength:
      "Hootshelf non è riuscito a leggere quanto dura “{{track}}”, quindi i tempi successivi sarebbero sbagliati. Questo audiolibro non può avere una trascrizione.",
    wrongNumber_one:
      "Questo audiolibro ha un solo file. File scelti: {{files}}. Scegli una sola trascrizione.",
    wrongNumber_other:
      "Questo audiolibro ha {{formatted}} file. File scelti: {{files}}. Scegli una trascrizione per tutto, o una per ogni file.",
    notWebVtt: "“{{file}}” non è un file WebVTT.",
    noLines: "“{{file}}” non ha righe.",
    afterEnd:
      "“{{file}}” ha una riga a {{start}}, ma il suo audio finisce a {{end}}. È di un altro audiolibro?",
    replaced:
      "Nel frattempo questo audiolibro è stato sostituito. Chiudi questa finestra e riprova.",
    tooLarge: "Questi file sono troppo grandi.",
  },
  replaceAudiobook:
    "Se ha una trascrizione, verrà rimossa anche quella, a meno che i nuovi file non ne portino una.",
  search: "Cerca nell’audiolibro",
  searchField: "Una frase che ricordi",
  searchAll: "Cerca negli audiolibri",
  inAudiobooks: "Negli audiolibri",
  showAll: "Mostra tutto",
  nothing: "Nessuna frase trovata.",
  typeMore: "Digita almeno tre lettere.",
  tooMany:
    "Questi sono i primi {{formatted}}. Aggiungi una parola per vederne meno.",
  playFrom: "Riproduci da {{time}}",
} satisfies Translation<"transcripts">;
