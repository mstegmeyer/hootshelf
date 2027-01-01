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
  open: "Ouvrir",
  more_one: "{{formatted}} de plus",
  more_other: "{{formatted}} de plus",
  ebooks_one: "{{formatted}} e-book",
  ebooks_other: "{{formatted}} e-books",
  audiobooks_one: "{{formatted}} livre audio",
  audiobooks_other: "{{formatted}} livres audio",
} satisfies Translation<"activity">;
