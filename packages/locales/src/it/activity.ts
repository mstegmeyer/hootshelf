import type { Translation } from "../types.ts";

export default {
  running: {
    transcript: "Trascrizione in corso",
    import: "Importazione in corso",
    upload: "Caricamento in corso",
  },
  done: {
    transcript: "Trascrizione pronta",
    import: "Importazione completata",
    upload: "Caricamento completato",
  },
  failed: {
    transcript: "Trascrizione interrotta",
    import: "Importazione interrotta",
    upload: "Caricamento interrotto",
  },
  more_one: "{{formatted}} in più",
  more_other: "{{formatted}} in più",
  toDecide_one: "{{formatted}} da decidere",
  toDecide_other: "{{formatted}} da decidere",
  newBooks_one: "{{formatted}} libro nuovo",
  newBooks_other: "{{formatted}} libri nuovi",
  reading_one: "{{formatted}} lettura",
  reading_other: "{{formatted}} letture",
  ebooks_one: "{{formatted}} e-book",
  ebooks_other: "{{formatted}} e-book",
  audiobooks_one: "{{formatted}} audiolibro",
  audiobooks_other: "{{formatted}} audiolibri",
} satisfies Translation<"activity">;
