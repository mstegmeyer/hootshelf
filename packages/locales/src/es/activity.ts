import type { Translation } from "../types.ts";

export default {
  running: {
    transcript: "Transcripción en curso",
    import: "Importación en curso",
    upload: "Subiendo",
  },
  done: {
    transcript: "Transcripción lista",
    import: "Importación terminada",
    upload: "Subida terminada",
  },
  failed: {
    transcript: "Transcripción interrumpida",
    import: "Importación interrumpida",
    upload: "Subida interrumpida",
  },
  more_one: "{{formatted}} más",
  more_other: "{{formatted}} más",
  toDecide_one: "{{formatted}} por decidir",
  toDecide_other: "{{formatted}} por decidir",
  newBooks_one: "{{formatted}} libro nuevo",
  newBooks_other: "{{formatted}} libros nuevos",
  reading_one: "{{formatted}} lectura",
  reading_other: "{{formatted}} lecturas",
  ebooks_one: "{{formatted}} e-book",
  ebooks_other: "{{formatted}} e-books",
  audiobooks_one: "{{formatted}} audiolibro",
  audiobooks_other: "{{formatted}} audiolibros",
} satisfies Translation<"activity">;
