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
  open: "Abrir",
  more_one: "{{formatted}} más",
  more_other: "{{formatted}} más",
  ebooks_one: "{{formatted}} e-book",
  ebooks_other: "{{formatted}} e-books",
  audiobooks_one: "{{formatted}} audiolibro",
  audiobooks_other: "{{formatted}} audiolibros",
} satisfies Translation<"activity">;
