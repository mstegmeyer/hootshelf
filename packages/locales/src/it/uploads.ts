import type { Translation } from "../types.ts";

export default {
  progress: "{{percent}}% caricato",
  file: "File {{number}} di {{count}}",
  cancel: "Annulla",
  continuing: "Ripresa di un caricamento precedente.",
  openBook: "Apri quel libro",
  incomplete: "Il caricamento non è completo.",
  beyondEnd:
    "L’audiolibro è più breve del tempo di ascolto già registrato. Prima rimuovi o correggi quei progressi.",
  ebook: {
    stopped:
      "Il caricamento si è interrotto. Scegli di nuovo lo stesso file per continuare.",
    unsupported: "Si possono aggiungere solo file EPUB e PDF.",
    unreadable: "Impossibile leggere questo file. Potrebbe essere danneggiato.",
    tooLarge: "Questo file è troppo grande.",
    duplicate: "Questo file è già nella biblioteca.",
  },
  audiobook: {
    stopped:
      "Il caricamento si è interrotto. Scegli di nuovo gli stessi file per continuare.",
    unsupported: "Si possono aggiungere solo file MP3, M4A e M4B.",
    unreadable: "Impossibile leggere un file. Potrebbe essere danneggiato.",
    tooLarge: "Un file è troppo grande.",
    duplicate: "Questo audiolibro è già nella biblioteca.",
  },
} satisfies Translation<"uploads">;
