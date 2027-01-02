import type { Translation } from "../types.ts";

export default {
  running: {
    transcript: "Transcription en cours",
    import: "Import en cours",
    upload: "Envoi en cours",
  },
  done: {
    transcript: "Transcription prête",
    import: "Import terminé",
    upload: "Envoi terminé",
  },
  failed: {
    transcript: "Transcription interrompue",
    import: "Import interrompu",
    upload: "Envoi interrompu",
  },
  more_one: "{{formatted}} de plus",
  more_other: "{{formatted}} de plus",
  toDecide_one: "{{formatted}} à décider",
  toDecide_other: "{{formatted}} à décider",
  newBooks_one: "{{formatted}} nouveau livre",
  newBooks_other: "{{formatted}} nouveaux livres",
  reading_one: "{{formatted}} lecture",
  reading_other: "{{formatted}} lectures",
  ebooks_one: "{{formatted}} e-book",
  ebooks_other: "{{formatted}} e-books",
  audiobooks_one: "{{formatted}} livre audio",
  audiobooks_other: "{{formatted}} livres audio",
} satisfies Translation<"activity">;
